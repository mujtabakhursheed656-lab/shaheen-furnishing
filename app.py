"""
Shaheen Furnishing — Hardened Multi-Template Flask Application
Security features:
- Server-side SQLite + session authentication (Owner & Customer roles separated)
- Ownership / token check on order tracking (prevents IDOR)
- 5-attempt / 15-minute login lockout per account/IP
- Parameterized SQL queries (prevents SQL injection)
- Image upload type & size validation (max 5 MB)
- No stack traces exposed in production (debug=False by default)
"""

from datetime import datetime, timedelta
from functools import wraps
import hmac
import json
import os
import secrets
import sqlite3
from flask import Flask, jsonify, render_template, request, session
from werkzeug.security import check_password_hash, generate_password_hash

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 5 * 1024 * 1024  # 5 MB upload limit
app.config["SESSION_COOKIE_HTTPONLY"] = True
app.config["SESSION_COOKIE_SAMESITE"] = "Lax"

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.path.join(BASE_DIR, "shaheen_furnishing.db")
ENV_PATH = os.path.join(BASE_DIR, ".env")


def load_env_file():
    """Load key=value pairs from .env if present (without external dependencies)."""
    if not os.path.exists(ENV_PATH):
        return
    with open(ENV_PATH, "r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


load_env_file()

app.secret_key = os.environ.get("SECRET_KEY") or secrets.token_hex(32)
OWNER_ADMIN_KEY = os.environ.get("OWNER_ADMIN_KEY", "SHAHEEN-ADMIN-2026")

MAX_LOGIN_ATTEMPTS = 5
LOCKOUT_MINUTES = 15
ALLOWED_IMAGE_PREFIXES = (
    "/static/images/",
    "data:image/jpeg;base64,",
    "data:image/jpg;base64,",
    "data:image/png;base64,",
    "data:image/webp;base64,",
)

DEFAULT_SHOP_INFO = {
    "name": "Shaheen Furnishing",
    "tagline": "CARPETS • CURTAINS • HOME",
    "phone": "0300 123 4567",
    "hours": "10 AM – 9 PM • Open All Days",
    "address": "Main Market, Near Bus Stand",
    "delivery": "Free home delivery in town",
}

DEFAULT_PRODUCTS = [
    {
        "name": "Royal Kashmiri Carpet",
        "category": "Carpets",
        "badge": "Bestseller",
        "rating": 4.9,
        "reviews": 86,
        "price": 4999,
        "description": (
            "A rich, densely woven carpet with a classic Kashmiri-inspired pattern. "
            "Soft underfoot, deep colour, and made to anchor a living room beautifully."
        ),
        "image": "/static/images/kashmiri-carpet.jpg",
    },
    {
        "name": "Classic Red Carpet 6x9",
        "category": "Carpets",
        "badge": "",
        "rating": 4.8,
        "reviews": 64,
        "price": 3499,
        "description": (
            "A generous 6x9 carpet in warm red tones with a timeless border. "
            "Easy to style with wooden furniture and neutral sofas."
        ),
        "image": "/static/images/kashmiri-carpet.jpg",
    },
    {
        "name": "Velvet Cushion Set of 5",
        "category": "Pillows",
        "badge": "Value Set",
        "rating": 4.8,
        "reviews": 142,
        "price": 899,
        "description": (
            "Five plush velvet cushions that instantly soften a sofa or bed. "
            "Firm filling, smooth finish, and colours that stay rich wash after wash."
        ),
        "image": "/static/images/velvet-cushions.jpg",
    },
    {
        "name": "Embroidered Sofa Cushions (Pair)",
        "category": "Pillows",
        "badge": "",
        "rating": 4.7,
        "reviews": 58,
        "price": 549,
        "description": (
            "Botanical embroidered cushions in warm terracotta and olive tones "
            "with hidden zipper closures for effortless care."
        ),
        "image": "/static/images/velvet-cushions.jpg",
    },
    {
        "name": "Linen-Blend Blackout Curtains",
        "category": "Curtains",
        "badge": "Popular",
        "rating": 4.9,
        "reviews": 95,
        "price": 1799,
        "description": (
            "Heavyweight textured linen-blend panels that block harsh afternoon "
            "glare and drape cleanly to the floor."
        ),
        "image": "/static/images/linen-curtains.jpg",
    },
    {
        "name": "Sheer Daylight Window Panels",
        "category": "Curtains",
        "badge": "",
        "rating": 4.6,
        "reviews": 41,
        "price": 1199,
        "description": (
            "Airy woven sheer curtains in warm ivory and rose hues that soften "
            "sunlight while keeping your room bright."
        ),
        "image": "/static/images/linen-curtains.jpg",
    },
    {
        "name": "Pure Cotton Block-Print Bedsheet",
        "category": "Bedsheets",
        "badge": "New",
        "rating": 4.8,
        "reviews": 73,
        "price": 1299,
        "description": (
            "Breathable 100% cotton double bedsheet with two matching pillow covers "
            "in an earthy floral block print."
        ),
        "image": "/static/images/cotton-bedsheet.jpg",
    },
    {
        "name": "Handwoven Kilim Runner Rug",
        "category": "Rugs",
        "badge": "",
        "rating": 4.7,
        "reviews": 39,
        "price": 2199,
        "description": (
            "Durable flatweave kilim runner for hallways, bedsides, and dining spaces. "
            "Reversible weave with rich geometric motifs."
        ),
        "image": "/static/images/shop-interior.jpg",
    },
]


def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    """Create SQLite tables and run safe migrations."""
    with get_db() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS owners (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                username TEXT NOT NULL UNIQUE,
                password_hash TEXT NOT NULL,
                created_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS customers (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                phone TEXT NOT NULL UNIQUE,
                email TEXT NOT NULL UNIQUE,
                address TEXT DEFAULT '',
                password_hash TEXT NOT NULL,
                created_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS shop_settings (
                id INTEGER PRIMARY KEY CHECK (id = 1),
                name TEXT NOT NULL,
                tagline TEXT NOT NULL,
                phone TEXT NOT NULL,
                hours TEXT NOT NULL,
                address TEXT NOT NULL,
                delivery TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS products (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                category TEXT NOT NULL,
                badge TEXT DEFAULT '',
                rating REAL DEFAULT 4.8,
                reviews INTEGER DEFAULT 0,
                price INTEGER NOT NULL,
                discount_percent INTEGER DEFAULT 0,
                offer_text TEXT DEFAULT '',
                description TEXT DEFAULT '',
                image TEXT DEFAULT '',
                color_images_json TEXT DEFAULT '{}'
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS orders (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                customer_name TEXT NOT NULL,
                phone TEXT NOT NULL,
                address TEXT DEFAULT '',
                items_json TEXT NOT NULL,
                total_amount INTEGER NOT NULL,
                status TEXT NOT NULL DEFAULT 'Ordered',
                order_token TEXT DEFAULT '',
                created_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS enquiries (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                phone TEXT NOT NULL,
                need TEXT NOT NULL,
                message TEXT DEFAULT '',
                created_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS reviews (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                product_id INTEGER NOT NULL,
                customer_id INTEGER NOT NULL,
                customer_name TEXT NOT NULL,
                rating INTEGER NOT NULL,
                comment TEXT DEFAULT '',
                created_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS login_attempts (
                attempt_key TEXT PRIMARY KEY,
                fail_count INTEGER NOT NULL DEFAULT 0,
                locked_until TEXT DEFAULT ''
            )
            """
        )

        # Safe migrations for existing databases
        for col_sql in [
            "ALTER TABLE products ADD COLUMN color_images_json TEXT DEFAULT '{}'",
            "ALTER TABLE products ADD COLUMN discount_percent INTEGER DEFAULT 0",
            "ALTER TABLE products ADD COLUMN offer_text TEXT DEFAULT ''",
            "ALTER TABLE orders ADD COLUMN order_token TEXT DEFAULT ''",
        ]:
            try:
                conn.execute(col_sql)
            except sqlite3.OperationalError:
                pass

        if not conn.execute("SELECT id FROM shop_settings WHERE id = 1").fetchone():
            conn.execute(
                """
                INSERT INTO shop_settings (id, name, tagline, phone, hours, address, delivery)
                VALUES (1, ?, ?, ?, ?, ?, ?)
                """,
                (
                    DEFAULT_SHOP_INFO["name"],
                    DEFAULT_SHOP_INFO["tagline"],
                    DEFAULT_SHOP_INFO["phone"],
                    DEFAULT_SHOP_INFO["hours"],
                    DEFAULT_SHOP_INFO["address"],
                    DEFAULT_SHOP_INFO["delivery"],
                ),
            )

        if conn.execute("SELECT COUNT(*) FROM products").fetchone()[0] == 0:
            for p in DEFAULT_PRODUCTS:
                conn.execute(
                    """
                    INSERT INTO products (name, category, badge, rating, reviews, price, description, image)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        p["name"],
                        p["category"],
                        p["badge"],
                        p["rating"],
                        p["reviews"],
                        p["price"],
                        p["description"],
                        p["image"],
                    ),
                )


def is_valid_image_src(src: str) -> bool:
    if not src:
        return True
    if len(src) > 3 * 1024 * 1024:  # 3 MB max per base64 image
        return False
    return src.startswith(ALLOWED_IMAGE_PREFIXES)


def get_attempt_key(identifier: str) -> str:
    ip = request.remote_addr or "unknown"
    return f"{ip}:{(identifier or '').strip().lower()}"


def check_lockout(key: str):
    """Return remaining minutes if locked, else 0."""
    with get_db() as conn:
        row = conn.execute("SELECT fail_count, locked_until FROM login_attempts WHERE attempt_key = ?", (key,)).fetchone()
    if not row or not row["locked_until"]:
        return 0
    locked_dt = datetime.fromisoformat(row["locked_until"])
    now = datetime.now()
    if now < locked_dt:
        return max(1, int((locked_dt - now).total_seconds() // 60) + 1)
    return 0


def record_failed_attempt(key: str):
    now = datetime.now()
    with get_db() as conn:
        row = conn.execute("SELECT fail_count FROM login_attempts WHERE attempt_key = ?", (key,)).fetchone()
        count = (row["fail_count"] if row else 0) + 1
        locked_until = ""
        if count >= MAX_LOGIN_ATTEMPTS:
            locked_until = (now + timedelta(minutes=LOCKOUT_MINUTES)).isoformat(timespec="seconds")
        conn.execute(
            """
            INSERT INTO login_attempts (attempt_key, fail_count, locked_until)
            VALUES (?, ?, ?)
            ON CONFLICT(attempt_key) DO UPDATE SET fail_count = excluded.fail_count, locked_until = excluded.locked_until
            """,
            (key, count, locked_until),
        )


def clear_failed_attempts(key: str):
    with get_db() as conn:
        conn.execute("DELETE FROM login_attempts WHERE attempt_key = ?", (key,))


def owner_required(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        if not session.get("owner_id"):
            return jsonify({"error": "Owner login required."}), 401
        return fn(*args, **kwargs)

    return wrapper


@app.context_processor
def inject_shop_info():
    with get_db() as conn:
        shop_row = conn.execute("SELECT * FROM shop_settings WHERE id = 1").fetchone()
        shop = dict(shop_row) if shop_row else DEFAULT_SHOP_INFO
        owner = None
        if session.get("owner_id"):
            owner_row = conn.execute(
                "SELECT id, name, username FROM owners WHERE id = ?", (session["owner_id"],)
            ).fetchone()
            if owner_row:
                owner = dict(owner_row)
        customer = None
        if session.get("customer_id"):
            cust_row = conn.execute(
                "SELECT id, name, phone, email, address FROM customers WHERE id = ?", (session["customer_id"],)
            ).fetchone()
            if cust_row:
                customer = dict(cust_row)
    return {"shop": shop, "current_owner": owner, "current_customer": customer}


# ---------------- Error Handlers (No Stack Traces Exposed) ----------------

@app.errorhandler(404)
def not_found(_err):
    if request.path.startswith("/api/"):
        return jsonify({"error": "Not found."}), 404
    return render_template("home.html"), 404


@app.errorhandler(500)
def server_error(_err):
    return jsonify({"error": "Internal server error."}), 500


# ---------------- Page Routes ----------------

@app.route("/")
def home():
    return render_template("home.html")


@app.route("/owner")
def owner_portal():
    return render_template("owner_portal.html")


@app.route("/account")
def customer_account():
    return render_template("customer_account.html")


@app.route("/admin/owner-register")
def private_owner_register_page():
    return render_template("owner_register.html")


# ---------------- Unified & Role Auth API (With 5-Attempt Lockout) ----------------

@app.route("/api/auth/login", methods=["POST"])
def unified_login():
    data = request.get_json(silent=True) or {}
    identifier = (data.get("identifier") or "").strip().lower()
    password = data.get("password") or ""
    key = get_attempt_key(identifier)

    mins = check_lockout(key)
    if mins > 0:
        return jsonify({"error": f"Too many failed attempts. Try again in {mins} minute(s)."}), 429

    with get_db() as conn:
        owner = conn.execute("SELECT * FROM owners WHERE LOWER(username) = ?", (identifier,)).fetchone()
        if owner and check_password_hash(owner["password_hash"], password):
            clear_failed_attempts(key)
            session.pop("customer_id", None)
            session["owner_id"] = owner["id"]
            return jsonify({"role": "owner", "redirect": "/owner"})

        cust = conn.execute(
            "SELECT * FROM customers WHERE LOWER(email) = ? OR phone = ?",
            (identifier, identifier),
        ).fetchone()
        if cust and check_password_hash(cust["password_hash"], password):
            clear_failed_attempts(key)
            session.pop("owner_id", None)
            session["customer_id"] = cust["id"]
            return jsonify({"role": "customer", "redirect": "/account"})

    record_failed_attempt(key)
    return jsonify({"error": "Invalid username/phone/email or password."}), 401


@app.route("/api/owner/register", methods=["POST"])
def owner_register():
    data = request.get_json(silent=True) or {}
    admin_key = (data.get("admin_key") or "").strip()
    is_existing_owner = bool(session.get("owner_id"))
    key = get_attempt_key("owner_register")

    mins = check_lockout(key)
    if mins > 0:
        return jsonify({"error": f"Too many failed attempts. Try again in {mins} minute(s)."}), 429

    if not is_existing_owner and not hmac.compare_digest(admin_key, OWNER_ADMIN_KEY):
        record_failed_attempt(key)
        return jsonify({"error": "Unauthorized. Valid Admin Secret Key is required."}), 403

    clear_failed_attempts(key)
    name = (data.get("name") or "").strip()
    username = (data.get("username") or "").strip().lower()
    password = data.get("password") or ""

    if not name or not username or len(password) < 4:
        return jsonify({"error": "Name, username, and a password (4+ chars) are required."}), 400

    pw_hash = generate_password_hash(password)
    created_at = datetime.now().isoformat(timespec="seconds")

    try:
        with get_db() as conn:
            cur = conn.execute(
                "INSERT INTO owners (name, username, password_hash, created_at) VALUES (?, ?, ?, ?)",
                (name, username, pw_hash, created_at),
            )
            owner_id = cur.lastrowid
    except sqlite3.IntegrityError:
        return jsonify({"error": "That username is already taken."}), 409

    session.pop("customer_id", None)
    session["owner_id"] = owner_id
    return jsonify({"status": "registered", "owner": {"id": owner_id, "name": name, "username": username}}), 201


@app.route("/api/owner/login", methods=["POST"])
def owner_login():
    data = request.get_json(silent=True) or {}
    username = (data.get("username") or "").strip().lower()
    password = data.get("password") or ""
    key = get_attempt_key(username)

    mins = check_lockout(key)
    if mins > 0:
        return jsonify({"error": f"Too many failed attempts. Try again in {mins} minute(s)."}), 429

    with get_db() as conn:
        owner = conn.execute("SELECT * FROM owners WHERE username = ?", (username,)).fetchone()

    if not owner or not check_password_hash(owner["password_hash"], password):
        record_failed_attempt(key)
        return jsonify({"error": "Invalid username or password."}), 401

    clear_failed_attempts(key)
    session.pop("customer_id", None)
    session["owner_id"] = owner["id"]
    return jsonify({"status": "logged_in", "owner": {"id": owner["id"], "name": owner["name"], "username": owner["username"]}})


@app.route("/api/owner/logout", methods=["POST"])
def owner_logout():
    session.pop("owner_id", None)
    return jsonify({"status": "logged_out"})


@app.route("/api/customer/register", methods=["POST"])
def customer_register():
    data = request.get_json(silent=True) or {}
    name = (data.get("name") or "").strip()
    phone = (data.get("phone") or "").strip()
    email = (data.get("email") or "").strip().lower()
    address = (data.get("address") or "").strip()
    password = data.get("password") or ""

    if not name or not phone or not email or len(password) < 4:
        return jsonify({"error": "Name, phone, email, and a password (4+ chars) are required."}), 400

    pw_hash = generate_password_hash(password)
    created_at = datetime.now().isoformat(timespec="seconds")

    try:
        with get_db() as conn:
            cur = conn.execute(
                "INSERT INTO customers (name, phone, email, address, password_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)",
                (name, phone, email, address, pw_hash, created_at),
            )
            cust_id = cur.lastrowid
    except sqlite3.IntegrityError:
        return jsonify({"error": "An account with that phone number or email already exists."}), 409

    session.pop("owner_id", None)
    session["customer_id"] = cust_id
    return jsonify({"status": "registered", "customer": {"id": cust_id, "name": name, "phone": phone, "email": email, "address": address}}), 201


@app.route("/api/customer/logout", methods=["POST"])
def customer_logout():
    session.pop("customer_id", None)
    return jsonify({"status": "logged_out"})


@app.route("/api/customer/history")
def customer_history():
    cust_id = session.get("customer_id")
    if not cust_id:
        return jsonify({"error": "Login required."}), 401
    with get_db() as conn:
        cust = conn.execute("SELECT phone FROM customers WHERE id = ?", (cust_id,)).fetchone()
        if not cust:
            return jsonify({"orders": [], "enquiries": []})
        phone = cust["phone"]
        ord_rows = conn.execute("SELECT * FROM orders WHERE phone = ? ORDER BY id DESC", (phone,)).fetchall()
        enq_rows = conn.execute("SELECT * FROM enquiries WHERE phone = ? ORDER BY id DESC", (phone,)).fetchall()

    orders = []
    for r in ord_rows:
        item = dict(r)
        item.pop("order_token", None)
        item["items"] = json.loads(item.pop("items_json", "[]"))
        orders.append(item)
    return jsonify({"orders": orders, "enquiries": [dict(r) for r in enq_rows]})


# ---------------- Shop Settings API ----------------

@app.route("/api/shop", methods=["GET"])
def get_shop_info():
    with get_db() as conn:
        row = conn.execute("SELECT * FROM shop_settings WHERE id = 1").fetchone()
    return jsonify(dict(row) if row else DEFAULT_SHOP_INFO)


@app.route("/api/shop", methods=["PUT"])
@owner_required
def update_shop_info():
    data = request.get_json(silent=True) or {}
    with get_db() as conn:
        current = dict(conn.execute("SELECT * FROM shop_settings WHERE id = 1").fetchone())
        phone = (data.get("phone") or current["phone"]).strip()
        hours = (data.get("hours") or current["hours"]).strip()
        address = (data.get("address") or current["address"]).strip()
        delivery = (data.get("delivery") or current["delivery"]).strip()
        conn.execute(
            "UPDATE shop_settings SET phone = ?, hours = ?, address = ?, delivery = ? WHERE id = 1",
            (phone, hours, address, delivery),
        )
        updated = dict(conn.execute("SELECT * FROM shop_settings WHERE id = 1").fetchone())
    return jsonify(updated)


# ---------------- Products API ----------------

@app.route("/api/products", methods=["GET"])
def list_products():
    category = request.args.get("category", "All").strip()
    query = request.args.get("q", "").strip().lower()
    sort_by = request.args.get("sort", "featured").strip()

    with get_db() as conn:
        rows = [dict(r) for r in conn.execute("SELECT * FROM products ORDER BY id ASC").fetchall()]

    for r in rows:
        try:
            r["color_images"] = json.loads(r.get("color_images_json") or "{}")
        except Exception:
            r["color_images"] = {}

    items = [
        p
        for p in rows
        if (category == "All" or p["category"].lower() == category.lower())
        and (
            not query
            or query in p["name"].lower()
            or query in p["category"].lower()
            or query in p["description"].lower()
        )
    ]

    if sort_by == "price-asc":
        items.sort(key=lambda x: x["price"])
    elif sort_by == "price-desc":
        items.sort(key=lambda x: x["price"], reverse=True)
    elif sort_by == "rating":
        items.sort(key=lambda x: x["rating"], reverse=True)

    return jsonify({"count": len(items), "products": items})


@app.route("/api/products", methods=["POST"])
@owner_required
def add_product():
    data = request.get_json(silent=True) or {}
    name = (data.get("name") or "").strip()
    category = (data.get("category") or "Carpets").strip()
    price = int(data.get("price") or 0)
    badge = (data.get("badge") or "").strip()
    description = (data.get("description") or "").strip()
    image = (data.get("image") or "/static/images/shop-interior.jpg").strip()

    if not name or price <= 0:
        return jsonify({"error": "Product name and valid price are required."}), 400
    if not is_valid_image_src(image):
        return jsonify({"error": "Invalid image format or file too large (max 3 MB)."}), 400

    with get_db() as conn:
        cur = conn.execute(
            """
            INSERT INTO products (name, category, badge, rating, reviews, price, description, image)
            VALUES (?, ?, ?, 5.0, 1, ?, ?, ?)
            """,
            (name, category, badge, price, description, image),
        )
        product = dict(conn.execute("SELECT * FROM products WHERE id = ?", (cur.lastrowid,)).fetchone())
        product["color_images"] = {}
    return jsonify(product), 201


@app.route("/api/products/<int:product_id>", methods=["PUT"])
@owner_required
def update_product(product_id: int):
    data = request.get_json(silent=True) or {}
    with get_db() as conn:
        row = conn.execute("SELECT * FROM products WHERE id = ?", (product_id,)).fetchone()
        if not row:
            return jsonify({"error": "Product not found."}), 404
        current = dict(row)
        name = (data.get("name") or current["name"]).strip()
        category = (data.get("category") or current["category"]).strip()
        badge = (data.get("badge") if "badge" in data else current["badge"]).strip()
        price = int(data.get("price") if data.get("price") is not None else current["price"])
        discount_percent = int(data.get("discount_percent") if data.get("discount_percent") is not None else (current.get("discount_percent") or 0))
        offer_text = (data.get("offer_text") if "offer_text" in data else (current.get("offer_text") or "")).strip()
        description = (data.get("description") if "description" in data else current["description"]).strip()
        image = (data.get("image") if "image" in data else current["image"]).strip()

        if not is_valid_image_src(image):
            return jsonify({"error": "Invalid image format or file too large."}), 400

        color_images = data.get("color_images")
        if color_images is None:
            try:
                color_images = json.loads(current.get("color_images_json") or "{}")
            except Exception:
                color_images = {}
        else:
            for _, img_val in color_images.items():
                if not is_valid_image_src(img_val):
                    return jsonify({"error": "Invalid colour image format or file too large."}), 400

        conn.execute(
            """
            UPDATE products
            SET name = ?, category = ?, badge = ?, price = ?, discount_percent = ?, offer_text = ?, description = ?, image = ?, color_images_json = ?
            WHERE id = ?
            """,
            (name, category, badge, price, discount_percent, offer_text, description, image, json.dumps(color_images), product_id),
        )
        updated = dict(conn.execute("SELECT * FROM products WHERE id = ?", (product_id,)).fetchone())
        updated["color_images"] = color_images
    return jsonify(updated)


@app.route("/api/products/<int:product_id>", methods=["DELETE"])
@owner_required
def delete_product(product_id: int):
    with get_db() as conn:
        conn.execute("DELETE FROM products WHERE id = ?", (product_id,))
    return jsonify({"status": "deleted", "id": product_id})


# ---------------- Orders (With Ownership / Token Check) ----------------

@app.route("/api/orders", methods=["POST"])
def create_order():
    data = request.get_json(silent=True) or {}
    customer_name = (data.get("customer_name") or "").strip()
    phone = (data.get("phone") or "").strip()
    address = (data.get("address") or "").strip()
    items = data.get("items") or []
    total_amount = int(data.get("total_amount") or 0)

    if not customer_name or not phone or not items:
        return jsonify({"error": "Customer name, phone, and at least one item are required."}), 400

    order_token = secrets.token_urlsafe(16)
    created_at = datetime.now().isoformat(timespec="seconds")
    with get_db() as conn:
        cur = conn.execute(
            """
            INSERT INTO orders (customer_name, phone, address, items_json, total_amount, status, order_token, created_at)
            VALUES (?, ?, ?, ?, ?, 'Ordered', ?, ?)
            """,
            (customer_name, phone, address, json.dumps(items), total_amount, order_token, created_at),
        )
        order_id = cur.lastrowid

    return jsonify({"status": "received", "order_id": order_id, "order_token": order_token}), 201


@app.route("/api/orders", methods=["GET"])
@owner_required
def list_orders():
    with get_db() as conn:
        rows = conn.execute("SELECT * FROM orders ORDER BY id DESC").fetchall()
    result = []
    for r in rows:
        item = dict(r)
        item.pop("order_token", None)
        item["items"] = json.loads(item.pop("items_json", "[]"))
        result.append(item)
    return jsonify(result)


@app.route("/api/orders/<int:order_id>", methods=["PATCH"])
@owner_required
def update_order_status(order_id: int):
    data = request.get_json(silent=True) or {}
    status = (data.get("status") or "Ordered").strip()
    allowed = ("Ordered", "Shipped", "Out for delivery", "Delivered", "Cancelled", "Pending", "Confirmed")
    if status not in allowed:
        return jsonify({"error": "Invalid order status."}), 400
    with get_db() as conn:
        conn.execute("UPDATE orders SET status = ? WHERE id = ?", (status, order_id))
    return jsonify({"id": order_id, "status": status})


@app.route("/api/orders/<int:order_id>/status", methods=["GET"])
def get_order_status(order_id: int):
    token = (request.args.get("token") or "").strip()
    with get_db() as conn:
        row = conn.execute(
            "SELECT id, customer_name, phone, total_amount, status, items_json, order_token, created_at FROM orders WHERE id = ?",
            (order_id,),
        ).fetchone()
    if not row:
        return jsonify({"error": "Order not found."}), 404

    is_owner = bool(session.get("owner_id"))
    is_customer_owner = False
    if session.get("customer_id"):
        with get_db() as conn:
            cust = conn.execute("SELECT phone FROM customers WHERE id = ?", (session["customer_id"],)).fetchone()
        if cust and cust["phone"] == row["phone"]:
            is_customer_owner = True

    token_ok = bool(row["order_token"] and token and hmac.compare_digest(row["order_token"], token))
    if not (is_owner or is_customer_owner or token_ok):
        return jsonify({"error": "Access denied."}), 403

    data = dict(row)
    data.pop("order_token", None)
    data.pop("phone", None)
    data["items"] = json.loads(data.pop("items_json", "[]"))
    return jsonify(data)


# ---------------- Enquiries ----------------

@app.route("/api/enquiry", methods=["POST"])
def create_enquiry():
    data = request.get_json(silent=True) or request.form
    name = (data.get("name") or "").strip()
    phone = (data.get("phone") or "").strip()
    need = (data.get("need") or "General").strip()
    message = (data.get("message") or "").strip()

    if not name or not phone:
        return jsonify({"error": "Name and phone number are required."}), 400

    created_at = datetime.now().isoformat(timespec="seconds")
    with get_db() as conn:
        cur = conn.execute(
            "INSERT INTO enquiries (name, phone, need, message, created_at) VALUES (?, ?, ?, ?, ?)",
            (name, phone, need, message, created_at),
        )
        enquiry_id = cur.lastrowid

    return jsonify({"status": "received", "enquiry_id": enquiry_id, "message": f"Thank you, {name}."}), 201


@app.route("/api/enquiries", methods=["GET"])
@owner_required
def list_enquiries():
    with get_db() as conn:
        rows = conn.execute("SELECT * FROM enquiries ORDER BY id DESC").fetchall()
    return jsonify([dict(r) for r in rows])


# ---------------- Verified Buyer Reviews ----------------

def has_purchased_product(phone: str, product_id: int) -> bool:
    with get_db() as conn:
        rows = conn.execute(
            "SELECT items_json FROM orders WHERE phone = ? AND status != 'Cancelled'",
            (phone,),
        ).fetchall()
    for r in rows:
        try:
            items = json.loads(r["items_json"] or "[]")
            if any(int(i.get("id", 0)) == int(product_id) for i in items):
                return True
        except Exception:
            pass
    return False


@app.route("/api/products/<int:product_id>/reviews", methods=["GET"])
def get_product_reviews(product_id: int):
    with get_db() as conn:
        rows = conn.execute(
            "SELECT id, customer_name, rating, comment, created_at FROM reviews WHERE product_id = ? ORDER BY id DESC",
            (product_id,),
        ).fetchall()

    can_review = False
    cust_id = session.get("customer_id")
    if cust_id:
        with get_db() as conn:
            cust = conn.execute("SELECT phone FROM customers WHERE id = ?", (cust_id,)).fetchone()
        if cust and has_purchased_product(cust["phone"], product_id):
            can_review = True

    return jsonify({"reviews": [dict(r) for r in rows], "can_review": can_review})


@app.route("/api/products/<int:product_id>/reviews", methods=["POST"])
def add_product_review(product_id: int):
    cust_id = session.get("customer_id")
    if not cust_id:
        return jsonify({"error": "Please sign in to your customer account first."}), 401

    with get_db() as conn:
        cust = conn.execute("SELECT id, name, phone FROM customers WHERE id = ?", (cust_id,)).fetchone()

    if not cust or not has_purchased_product(cust["phone"], product_id):
        return jsonify({"error": "Only customers who have purchased this product can leave a review."}), 403

    data = request.get_json(silent=True) or {}
    rating = max(1, min(5, int(data.get("rating") or 5)))
    comment = (data.get("comment") or "").strip()
    if not comment:
        return jsonify({"error": "Please write a short review comment."}), 400

    created_at = datetime.now().strftime("%Y-%m-%d %H:%M")
    with get_db() as conn:
        conn.execute(
            "INSERT INTO reviews (product_id, customer_id, customer_name, rating, comment, created_at) VALUES (?, ?, ?, ?, ?, ?)",
            (product_id, cust["id"], cust["name"], rating, comment, created_at),
        )
        stats = conn.execute(
            "SELECT AVG(rating) AS avg_r, COUNT(*) AS cnt FROM reviews WHERE product_id = ?",
            (product_id,),
        ).fetchone()
        if stats and stats["cnt"]:
            conn.execute(
                "UPDATE products SET rating = ?, reviews = ? WHERE id = ?",
                (round(float(stats["avg_r"]), 1), int(stats["cnt"]), product_id),
            )

    return jsonify({"status": "added"}), 201


if __name__ == "__main__":
    init_db()
    debug_mode = os.environ.get("FLASK_DEBUG", "0") == "1"
    app.run(debug=debug_mode, host="0.0.0.0", port=5000)
