from flask import Flask, request, jsonify, session

import os
from werkzeug.security import generate_password_hash, check_password_hash

app = Flask(__name__)
app.secret_key = os.environ.get("FLASK_SECRET_KEY", "dev-only-insecure-key")  # secret from the environment; the fallback is for LOCAL DEV ONLY, never deploy with it

# store password hashes, never plaintext passwords
sample_users = {
    f"user_{i}": generate_password_hash(f"password_{i}") for i in range(10)
}

@app.route("/login", methods=["POST"])
def login():
    """
    {
        "username": "user_1",
        "password": "password_1",
    }
    """
    if request.method != 'POST':
        return jsonify({
            "message":"Failed, Only post request allowed"
        })
    data = request.get_json(silent=True) or {}  # bad/missing JSON body -> 401 instead of a 500
    # .get(): an unknown username gives a 401 instead of a KeyError/500; the password is checked against the stored hash
    password_hash = sample_users.get(str(data.get("username", "")))
    if password_hash and check_password_hash(password_hash, str(data.get("password", ""))):
        session['username'] = data.get("username")
        return jsonify({
            "message":"login successful"
        })
    else:
        return jsonify({
            "message":"login failed"
        }), 401  # a failed login must not return 200

@app.route("/logout")
def logout():
    session.pop('username',None)
    return jsonify({
            "message":"logout successful"
    })

@app.route("/")
def home():
    if 'username' in session:
        return f"<h1>Welcome {session['username']}</h1>"
    else:
        return jsonify({
            "message":"Please login"
        })

if __name__ == '__main__':
    app.run(debug=True)