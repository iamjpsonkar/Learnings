from flask import Flask, request, jsonify
from flask_jwt_extended import JWTManager, jwt_required, get_jwt_identity, create_access_token
from datetime import timedelta

import os
from werkzeug.security import generate_password_hash, check_password_hash

app = Flask(__name__)
app.secret_key = os.environ.get("FLASK_SECRET_KEY", "dev-only-insecure-key")  # secret from the environment; the fallback is for LOCAL DEV ONLY, never deploy with it
app.config["JWT_SECRET_KEY"] = os.environ.get("JWT_SECRET_KEY", "dev-only-insecure-jwt-key")  # secret from the environment; the fallback is for LOCAL DEV ONLY, never deploy with it
app.config["JWT_ACCESS_TOKEN_EXPIRES"] = timedelta(minutes=1)

jwt = JWTManager(app)

# store password hashes, never plaintext passwords
sample_users = {
    f"user_{i}": generate_password_hash(f"password_{i}") for i in range(10)
}

sample_access = {
    f"user_{i}": "write" for i in range(0,10,2)
}

@app.route("/login",methods=["POST"])
def login():
    data = request.get_json(silent=True) or {}  # bad/missing JSON body -> 401 instead of a 500
    # .get(): an unknown username gives a 401 instead of a KeyError/500; the password is checked against the stored hash
    password_hash = sample_users.get(str(data.get("username", "")))
    if password_hash and check_password_hash(password_hash, str(data.get("password", ""))):
        access_token = create_access_token(identity=data.get("username"))
        return jsonify({'access_token': access_token})
    else:
        return jsonify({
            "message":"login failed"
        }), 401  # a failed login must not return 200

@app.route("/", methods=["GET"])
@jwt_required()
def home():
    user = get_jwt_identity()
    if user:
        return f"<h1>Welcome {user}</h1>"
    else:
        return jsonify({
            "message":"Please login"
        })

@app.route("/update", methods=["GET"])
@jwt_required()
def update():
    user = get_jwt_identity()
    if sample_access.get(user) == 'write':
        return jsonify({
            "message": f"Welcome {user}, have write permission"
        })
    else:
        return jsonify({
            "message": f"{user}, does not have write permission"
        })

if __name__ == '__main__':
    app.run(debug=True)