from flask import Flask, request, jsonify, send_from_directory, session, redirect, url_for
from flask_pymongo import PyMongo
from flask_cors import CORS
from bson.objectid import ObjectId
from datetime import datetime
import logging
import os
from functools import wraps

from config import MONGO_URI, SECRET_KEY
from utils import generate_otp, send_email_otp, generate_qr

app = Flask(__name__)
app.config["MONGO_URI"] = MONGO_URI

# Configure logging
logging.basicConfig(filename='app.log', level=logging.INFO,
                    format='%(asctime)s %(levelname)s: %(message)s [in %(pathname)s:%(lineno)d]')

# Example log message
app.logger.info("App started")

app.config["SECRET_KEY"] = SECRET_KEY

# Session configuration for localhost development
app.config["SESSION_COOKIE_SAMESITE"] = "Lax"
app.config["SESSION_COOKIE_SECURE"] = False

mongo = PyMongo(app)

# Allow CORS for common frontend ports (React: 3000, Vite: 5173, VS Code Live Server: 5500)
CORS(app, supports_credentials=True, origins=["http://localhost:3000", "http://127.0.0.1:3000", "http://localhost:5173", "http://127.0.0.1:5500", "http://localhost:5000"])

# Get the absolute path of the directory where app.py is located
BASE_DIR = os.path.dirname(os.path.abspath(__file__))

# Test MongoDB Connection
try:
    with app.app_context():
        mongo.db.command('ping')
        print("MongoDB Connected Successfully!")
except Exception as e:
    print(f"Error connecting to MongoDB: {e}")

QR_CODES_DIR = os.path.join(BASE_DIR, "qr_codes")
os.makedirs(QR_CODES_DIR, exist_ok=True)

users = mongo.db.users
spaces = mongo.db.spaces
bookings = mongo.db.bookings
wishlists = mongo.db.wishlists

# List of admin emails.
ADMIN_EMAILS = ["vidyashreetn05@gmail.com"] # <-- Your admin email is now correctly set

def serialize_cursor(cursor):
    return [{**doc, "_id": str(doc["_id"])} for doc in cursor]

# Decorator to check for admin session

def has_role(role):
    def decorator(f):
        @wraps(f)
        def decorated_function(*args, **kwargs):
            if not session.get("is_admin"):
                session.pop("email", None)
                return jsonify({"error": "Admin access required"}), 403
            user = users.find_one({"email": session["email"]})
            if not user or user["role"] != role:
                return jsonify({"error": "Insufficient permissions"}), 403
            return f(*args, **kwargs)
        return decorated_function
    return decorator

def admin_required(f):
    @wraps(f)
    def decorated_function(*args, **kwargs):
        if not session.get("is_admin"):
            session.pop("email", None)
            if request.path.startswith('/api/'):
                return jsonify({"error": "Admin access required"}), 403
            return redirect(url_for('admin_login'))
        return f(*args, **kwargs)
    return decorated_function

# =============================
# AUTHENTICATION WITH EMAIL OTP
# =============================

@app.route("/send-otp", methods=["POST"])
def send_otp():
    email = request.json["email"].strip().lower()

    otp = generate_otp()
    print(f"DEBUG OTP for {email}: {otp}")
    # print(f"DEBUG OTP for {email}: {otp}") # Commented out for security
    app.logger.info(f"OTP sent to email: {email}")
    
    # Save the OTP to the database (upsert=True creates user if not exists)
    users.update_one(
        {"email": email},
        {"$set": {"otp": otp, "verified": False}},
        upsert=True
    )

    try:
        send_email_otp(email, otp)
    except Exception as e: # Changed variable name to 'e'
        print(f"Failed to send email (check config): {e}")

    return jsonify({"message": "OTP sent to email"})


@app.route("/verify-otp", methods=["POST"])
def verify_otp():
    email = request.json["email"].strip().lower()
    otp = str(request.json["otp"]).strip()

    user = users.find_one({"email": email, "otp": otp})

    if user:
        # Check if user is blocked
        if user.get("blocked"):
            return jsonify({"error": "Your account has been blocked. Please contact support."}), 403

        users.update_one({"email": email},
                         {"$set": {"verified": True}})
        
        # Set session for user login to maintain state for all users
        session["email"] = email
        
        is_admin = email in ADMIN_EMAILS
        if is_admin:
            session["is_admin"] = True
        # For both users and admins, return a consistent structure.
        # The frontend will decide what to show based on 'isAdmin'.
        return jsonify({
            "message": "Verified",
            "isAdmin": is_admin,
            "role": user.get("role", "user"),
            "user": {"email": email}
        })
    else:
        return jsonify({"error": "Invalid OTP"}), 400

# =============================
# GENERAL AUTH ROUTES
# =============================
@app.route("/logout", methods=["POST"])
def logout():
    session.clear()
    return jsonify({"message": "Logged out successfully"})

# =============================
# ADMIN PANEL & AUTH
# =============================
@app.route("/admin/login")
def admin_login():
    # If admin is already logged in, redirect to dashboard
    if session.get("is_admin"):
        return redirect(url_for('admin_panel'))
    return send_from_directory(BASE_DIR, 'admin_login.html')

@app.route("/admin")
@admin_required
def admin_panel():
    return send_from_directory(BASE_DIR, 'admin.html')

@app.route("/admin/logout")
def admin_logout():
    session.pop("is_admin", None)

    session.pop("email", None)
    return redirect(url_for('admin_login'))

# =============================
# ADMIN API ENDPOINTS
# =============================
@app.route("/api/admin/send-otp", methods=["POST"])
def send_admin_otp():
    email = request.json.get("email")
    if not email:
        return jsonify({"error": "Email is required"}), 400

    email = email.strip().lower()

    # IMPORTANT: Check if the email belongs to an admin
    if email not in ADMIN_EMAILS:
        return jsonify({"error": "This email is not authorized for admin access."}), 403


    otp = generate_otp()
    print(f"DEBUG ADMIN OTP for {email}: {otp}")
    app.logger.info(f"Admin OTP sent to email: {email}")

    # Only store the OTP in the database when it's an admin
    users.update_one(
        {"email": email},
        {"$set": {"otp": otp, "verified": False}},
        upsert=True)

    try:
        send_email_otp(email, otp)
    except Exception as e:
        print(f"Failed to send email (check config): {e}")

    return jsonify({"message": "OTP sent to your admin email."})


@app.route("/api/admin/login", methods=["POST"])
def verify_admin_login():
    email = request.json.get("email")
    otp = request.json.get("otp")

    if not email or not otp:
        return jsonify({"error": "Email and OTP are required"}), 400

    email = email.strip().lower()
    otp = str(otp).strip()

    if email not in ADMIN_EMAILS:
        print("Email not authorized")
        return jsonify({"error": "Unauthorized"}), 403

    user = users.find_one({"email": email, "otp": otp})

    if user:
        if user.get("blocked"):
            return jsonify({"error": "Your admin account is blocked."}), 403

        print("User verified successfully!")
        session["is_admin"] = True

        session["email"] = email
        print("Successfully logged in")
        users.update_one({"email": email}, {"$set": {"verified": True}})
        return jsonify({"message": "Login successful. Redirecting...", "isAdmin": True})
    else:
        return jsonify({"error": "Invalid OTP or email."}), 401
        
@app.route("/api/admin/users", methods=["GET"])


@admin_required

def list_users():
    all_users = users.find()
    return jsonify(serialize_cursor(all_users))

@app.route("/api/admin/users/<user_id>/block", methods=["POST"])
@admin_required
def toggle_user_block(user_id):
    user = users.find_one({"_id": ObjectId(user_id)})
    if not user:
        return jsonify({"error": "User not found"}), 404
    
    # Toggle the blocked status (default to False if not present)
    new_status = not user.get("blocked", False)
    users.update_one({"_id": ObjectId(user_id)}, {"$set": {"blocked": new_status}})
    
    action = "blocked" if new_status else "unblocked"
    return jsonify({"message": f"User {action} successfully", "blocked": new_status})

@app.route("/api/admin/bookings/<booking_id>/refund", methods=["POST"])
@admin_required
def refund_booking(booking_id):
    result = bookings.update_one(
        {"_id": ObjectId(booking_id)},
        {"$set": {"status": "refunded"}}
    )
    return jsonify({"message": "Booking marked as refunded"})

@app.route("/api/admin/users/<user_id>", methods=["DELETE"])
@admin_required
def delete_user(user_id):
    result = users.delete_one({"_id": ObjectId(user_id)})
    if result.deleted_count:
        return jsonify({"message": "User deleted successfully"})

@app.route("/api/admin/add-space", methods=["POST"])
@admin_required
def add_space():
    data = request.json

    # Default image if none provided
    images = data.get("images", [])
    if not images:
        images = ["https://images.unsplash.com/photo-1497366811353-6870744d04b2?auto=format&fit=crop&w=400&q=80"]

    if not (1 <= float(data["price"]) <= 10000):
        return jsonify({"error": "Price must be between 1 and 10000"}), 400

    space = {
        "name": data["name"],
        "type": data["type"],
        "floor": int(data["floor"]),
        "rows": data.get("rows", 5),
        "cols": data.get("cols", 5),
        "capacity": int(data["capacity"]),
        "price": float(data["price"]),
        "images": images
    }

    spaces.insert_one(space)
    return jsonify({"message": "Space added"})

@app.route("/api/admin/spaces/<space_id>", methods=["PUT"])
@admin_required
def update_space(space_id):
    data = request.json
    if not (1 <= float(data["price"]) <= 10000):
        return jsonify({"error": "Price must be between 1 and 10000"}), 400

    update_data = {
        "$set": {
            "name": data["name"],
            "type": data["type"],
            "floor": int(data["floor"]),
            "capacity": int(data["capacity"]),
            "price": float(data["price"]),
            "images": data.get("images", [])
        }
    }
    result = spaces.update_one({"_id": ObjectId(space_id)}, update_data)
    if result.matched_count:
        return jsonify({"message": "Space updated successfully"})
    else:
        return jsonify({"error": "Space not found"}), 404

@app.route("/api/admin/spaces/<space_id>", methods=["DELETE"])
@admin_required
def delete_space(space_id):
    result = spaces.delete_one({"_id": ObjectId(space_id)})
    if result.deleted_count:
        return jsonify({"message": "Space deleted successfully"})
    else:
        return jsonify({"error": "Space not found"}), 404


@app.route("/api/admin/stats", methods=["GET"])
@admin_required
def get_admin_stats():
    user_count = users.count_documents({})
    space_count = spaces.count_documents({})
    booking_count = bookings.count_documents({})
    active_booking_count = bookings.count_documents({"status": "booked"})
    
    return jsonify({
        "users": user_count,
        "spaces": space_count,
        "bookings": booking_count,
        "active_bookings": active_booking_count
    })

@app.route("/api/admin/all-bookings", methods=["GET"])
@admin_required
def get_all_bookings():
    # Fetch all bookings sorted by newest first
    all_b = list(bookings.find().sort("created_at", -1))
    result = []
    for b in all_b:
        space = spaces.find_one({"_id": ObjectId(b["space_id"])})
        result.append({
            "_id": str(b["_id"]),
            "user_email": b.get("user_id", "Unknown"),
            "space_name": space["name"] if space else "Unknown Space",
            "date": b.get("date"),
            "time_slot": b.get("time_slot"),
            "status": b.get("status", "booked"),
            "seat_id": b.get("seat_id", "-")
        })
    return jsonify(result)

# =============================
# GET AVAILABLE SPACES
# =============================
@app.route("/spaces", methods=["GET"])
def get_spaces():
    query = {}
    floor = request.args.get("floor")
    if floor:
        try:
            # Make sure floor is an integer for the query
            query["floor"] = int(floor)
        except (ValueError, TypeError):
            pass # Ignore if floor is not a valid number
    return jsonify(serialize_cursor(spaces.find(query)))

# =============================
# GET SINGLE SPACE
# =============================
@app.route("/spaces/<space_id>", methods=["GET"])
def get_space(space_id):
    space = spaces.find_one({"_id": ObjectId(space_id)})
    if space:
        space["_id"] = str(space["_id"])
        return jsonify(space)
    return jsonify({"error": "Space not found"}), 404

# =============================
# SMART SEARCH
# =============================
@app.route("/search", methods=["GET"])
def search_space():
    query = request.args.get("q", "") # Use a default empty string
    results = spaces.find({"name": {"$regex": query, "$options": "i"}})
    return jsonify(serialize_cursor(results))

@app.route("/")
def home():
    return send_from_directory(BASE_DIR, 'index.html')

# =============================
# CHECK SEAT AVAILABILITY
# =============================
@app.route("/bookings/check", methods=["GET"])
def get_booked_seats():
    space_id = request.args.get("space_id")
    date = request.args.get("date")
    time_slot = request.args.get("time_slot")
    
    query = {
        "space_id": space_id,
        "date": date,
        "time_slot": time_slot,
        "status": "booked"
    }
    
    results = bookings.find(query)
    booked_seats = [b.get("seat_id") for b in results if b.get("seat_id")]
    return jsonify(booked_seats)

# =============================
# BOOK SPACE
# =============================
@app.route("/book", methods=["POST"])
def book_space():
    data = request.json

    seat_id = data.get("seat_id")

    # Prevent double booking
    query = {
        "space_id": data["space_id"],
        "date": data["date"],
        "time_slot": data["time_slot"],
        "status": "booked"
    }
    if seat_id:
        query["seat_id"] = seat_id

    existing = bookings.find_one(query)

    if existing:
        return jsonify({"error": "This time slot is already booked"}), 400

    booking = {
        "user_id": data["user_id"],
        "space_id": data["space_id"],
        "date": data["date"],
        "time_slot": data["time_slot"],
        "seat_id": seat_id,
        "status": "booked",
        "created_at": datetime.now()
    }

    booking_id = bookings.insert_one(booking).inserted_id

    # Generate QR Code
    qr_path = generate_qr(str(booking_id), str(booking_id))

    bookings.update_one(
        {"_id": booking_id},
        {"$set": {"qr_code": qr_path}}
    )

    return jsonify({
        "message": "Booking confirmed",
        "booking_id": str(booking_id),
        "qr_code": qr_path
    })

@app.route('/qr_codes/<path:filename>')
def serve_qr(filename):
    return send_from_directory(QR_CODES_DIR, filename)


# =============================
# MY BOOKINGS
# =============================
@app.route("/my-bookings/<user_id>", methods=["GET"])
def my_bookings(user_id):
    result = bookings.find({"user_id": user_id})
    return jsonify(serialize_cursor(result))

# =============================
# WISHLIST
# =============================

@app.route("/api/wishlist", methods=["POST"])
def add_to_wishlist():
    # NOTE: In a production app, user_id should come from a secure session,
    # not the request body.
    data = request.json
    user_id = data.get("user_id")
    space_id = data.get("space_id")

    if not user_id or not space_id:
        return jsonify({"error": "user_id and space_id are required"}), 400

    # Check if space exists
    try:
        if not spaces.find_one({"_id": ObjectId(space_id)}):
            return jsonify({"error": "Space not found"}), 404
    except Exception:
        return jsonify({"error": "Invalid space_id format"}), 400

    # Avoid duplicates
    existing = wishlists.find_one({"user_id": user_id, "space_id": space_id})
    if existing:
        return jsonify({"message": "Already in wishlist"}), 200

    wishlist_item = {
        "user_id": user_id,
        "space_id": space_id,
        "added_at": datetime.now()
    }
    wishlists.insert_one(wishlist_item)

    return jsonify({"message": "Added to wishlist"}), 201

@app.route("/api/wishlist/<user_id>", methods=["GET"])
def get_wishlist(user_id):
    # NOTE: In a production app, you should verify that the logged-in user
    # is the one requesting their wishlist.
    user_wishlist = wishlists.find({"user_id": user_id})
    return jsonify(serialize_cursor(user_wishlist))

@app.route("/api/wishlist/<user_id>/<space_id>", methods=["DELETE"])
def remove_from_wishlist(user_id, space_id):
    # NOTE: In a production app, you should verify that the logged-in user
    # is the one performing this action.
    result = wishlists.delete_one({"user_id": user_id, "space_id": space_id})

    if result.deleted_count:
        return jsonify({"message": "Removed from wishlist"})
    else:
        return jsonify({"error": "Item not found in wishlist"}), 404

# =============================
# CANCEL BOOKING
# =============================
@app.route("/cancel/<booking_id>", methods=["DELETE"])
def cancel_booking(booking_id):
    result = bookings.update_one(
        {"_id": ObjectId(booking_id)},
        {"$set": {"status": "cancelled"}}
    )
    if result.matched_count:
        return jsonify({"message": "Booking cancelled"})
    else:
        return jsonify({"error": "Booking not found"}), 404


# =============================
# RECOMMENDATION SYSTEM
# =============================
@app.route("/recommend/<user_id>", methods=["GET"])
def recommend(user_id):
    # Find the most recent *successful* booking
    last_booking = bookings.find_one(
        {"user_id": user_id, "status": "booked"},
        sort=[("created_at", -1)]
    )

    if not last_booking:
        return jsonify(serialize_cursor(spaces.find().limit(3)))

    # Find the space details from the last booking
    last_booked_space = spaces.find_one({"_id": ObjectId(last_booking["space_id"])})

    if not last_booked_space:
        return jsonify(serialize_cursor(spaces.find().limit(3)))

    # Recommend other spaces of the same type, excluding the one they last booked
    recommendations = spaces.find({
        "type": last_booked_space["type"],
        "_id": {"$ne": ObjectId(last_booking["space_id"])}
    }).limit(3)

    return jsonify(serialize_cursor(recommendations))

# Serve ANY static file (css, js, images, etc.) requested by the HTML
# IMPORTANT: This must be the LAST route to avoid blocking API endpoints
@app.route('/<path:filename>')
def serve_static(filename):
    return send_from_directory(BASE_DIR, filename)

if __name__ == "__main__":
    # Ensure we are in the correct directory so relative paths (like qr_codes/) work
    if os.path.exists(BASE_DIR):
        os.chdir(BASE_DIR)

    # Use standard Flask server for development (better logs, auto-reload)
    print("Starting Flask Server. Access User App at http://localhost:5000/")
    app.run(debug=True, port=5000, host="0.0.0.0")
