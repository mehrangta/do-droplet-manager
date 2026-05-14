import os
import sys
import json
from flask import Flask, render_template, request, jsonify
from dotenv import load_dotenv

if getattr(sys, 'frozen', False):
    # PyInstaller creates a temp folder and stores path in _MEIPASS
    base_dir = sys._MEIPASS
    # Look for .env in the same folder as the .exe
    env_path = os.path.join(os.path.dirname(sys.executable), '.env')
else:
    base_dir = os.path.dirname(os.path.abspath(__file__))
    # Look for .env in the project root
    env_path = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), '.env')

load_dotenv(env_path)

app = Flask(
    __name__,
    template_folder=os.path.join(base_dir, 'templates'),
    static_folder=os.path.join(base_dir, 'static')
)

# ── helpers ──────────────────────────────────────────────────────────────────

def make_client(token: str):
    from pydo import Client
    return Client(token=token)

def get_exe_dir():
    if getattr(sys, 'frozen', False):
        return os.path.dirname(sys.executable)
    else:
        return os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

def get_local_ssh_keys():
    ssh_dir = os.path.join(get_exe_dir(), 'ssh')
    keys = []
    if not os.path.exists(ssh_dir):
        try:
            os.makedirs(ssh_dir, exist_ok=True)
        except Exception:
            pass
        return keys

    try:
        for file in os.listdir(ssh_dir):
            if file.endswith('.pub'):
                path = os.path.join(ssh_dir, file)
                with open(path, 'r', encoding='utf-8') as f:
                    content = f.read().strip()
                    keys.append({"name": file, "public_key": content})
    except Exception:
        pass
    return keys

def sync_local_ssh_keys(client, remote_keys):
    local_keys = get_local_ssh_keys()
    for lk in local_keys:
        found = any(rk["name"] == lk["name"] or rk["public_key"] == lk["public_key"] for rk in remote_keys)
        if not found:
            new_key, err = safe_get(client.ssh_keys.create, body={"name": lk["name"], "public_key": lk["public_key"]})
            if not err and new_key and "ssh_key" in new_key:
                remote_keys.append(new_key["ssh_key"])

def get_configs_file():
    return os.path.join(get_exe_dir(), 'past_configs.json')

def load_past_configs():
    path = get_configs_file()
    if os.path.exists(path):
        try:
            with open(path, 'r', encoding='utf-8') as f:
                return json.load(f)
        except Exception:
            pass
    return []

def save_past_config(config):
    configs = load_past_configs()
    config_entry = {
        "name": config.get("name"),
        "region": config.get("region"),
        "size": config.get("size"),
        "image": config.get("image"),
        "ssh_key_ids": config.get("ssh_key_ids", []),
        "ipv6": config.get("ipv6", False),
        "monitoring": config.get("monitoring", True),
        "backups": config.get("backups", False),
        "user_data": config.get("user_data", "")
    }
    
    if config_entry not in configs:
        configs.insert(0, config_entry)
        configs = configs[:20]
        path = get_configs_file()
        try:
            with open(path, 'w', encoding='utf-8') as f:
                json.dump(configs, f, indent=2)
        except Exception:
            pass

def safe_get(fn, *args, **kwargs):
    """Call a pydo method and return (data, error)."""
    try:
        return fn(*args, **kwargs), None
    except Exception as e:
        return None, str(e)


# ── routes ───────────────────────────────────────────────────────────────────

@app.route("/")
def index():
    token = os.environ.get("DO_TOKEN") or os.environ.get("DIGITALOCEAN_TOKEN") or os.environ.get("DIGITALOCEAN_ACCESS_TOKEN") or ""
    return render_template("index.html", initial_token=token)


@app.route("/api/validate", methods=["POST"])
def validate():
    """Validate the API token and return account info."""
    token = (request.json or {}).get("token", "").strip()
    if not token:
        return jsonify({"ok": False, "error": "No token provided"}), 400

    client = make_client(token)
    data, err = safe_get(client.account.get)
    if err:
        return jsonify({"ok": False, "error": err}), 401

    acc = data.get("account", {})
    return jsonify({
        "ok": True,
        "email": acc.get("email", "unknown"),
        "status": acc.get("status", "unknown"),
        "droplet_limit": acc.get("droplet_limit", "?"),
    })


@app.route("/api/options", methods=["POST"])
def options():
    """Fetch regions, sizes, and OS images in one call."""
    token = (request.json or {}).get("token", "").strip()
    if not token:
        return jsonify({"ok": False, "error": "No token"}), 400

    client = make_client(token)

    # Regions
    reg_resp, err = safe_get(client.regions.list, per_page=200)
    if err:
        return jsonify({"ok": False, "error": f"Regions: {err}"}), 500
    regions = [
        {"name": r["name"], "slug": r["slug"], "available": r.get("available", True)}
        for r in reg_resp.get("regions", [])
        if r.get("available", True)
    ]

    # Sizes
    sz_resp, err = safe_get(client.sizes.list, per_page=200)
    if err:
        return jsonify({"ok": False, "error": f"Sizes: {err}"}), 500
    sizes = [
        {
            "slug": s["slug"],
            "vcpus": s["vcpus"],
            "memory": s["memory"],
            "disk": s["disk"],
            "price_monthly": s["price_monthly"],
            "available": s.get("available", True),
            "regions": s.get("regions", []),
        }
        for s in sz_resp.get("sizes", [])
        if s.get("available", True)
    ]

    # Images (distribution only)
    img_resp, err = safe_get(client.images.list, type="distribution", per_page=200)
    if err:
        return jsonify({"ok": False, "error": f"Images: {err}"}), 500
    images = [
        {
            "id": i["id"],
            "slug": i.get("slug") or str(i["id"]),
            "name": i.get("description") or i.get("name", "Unknown"),
            "distribution": i.get("distribution", ""),
        }
        for i in img_resp.get("images", [])
        if i.get("slug")
    ]

    # SSH Keys
    key_resp, err = safe_get(client.ssh_keys.list, per_page=200)
    ssh_keys = []
    if not err:
        remote_keys = key_resp.get("ssh_keys", [])
        sync_local_ssh_keys(client, remote_keys)
        ssh_keys = [
            {"id": k["id"], "name": k["name"]}
            for k in remote_keys
        ]

    return jsonify({
        "ok": True,
        "regions": regions,
        "sizes": sizes,
        "images": images,
        "ssh_keys": ssh_keys,
    })


@app.route("/api/create", methods=["POST"])
def create():
    """Create a droplet and return its info."""
    body = request.json or {}
    token = body.get("token", "").strip()
    if not token:
        return jsonify({"ok": False, "error": "No token"}), 400

    name = body.get("name", "my-droplet").strip() or "my-droplet"
    region = body.get("region", "")
    size = body.get("size", "")
    image = body.get("image", "")
    ssh_key_ids = body.get("ssh_key_ids", [])
    ipv6 = body.get("ipv6", False)
    monitoring = body.get("monitoring", True)
    backups = body.get("backups", False)
    user_data = body.get("user_data", "")

    if not all([region, size, image]):
        return jsonify({"ok": False, "error": "Region, size and image are required"}), 400

    client = make_client(token)

    droplet_req = {
        "name": name,
        "region": region,
        "size": size,
        "image": image,
        "ipv6": ipv6,
        "monitoring": monitoring,
        "backups": backups,
    }
    if user_data:
        droplet_req["user_data"] = user_data
    if ssh_key_ids:
        droplet_req["ssh_keys"] = ssh_key_ids

    resp, err = safe_get(client.droplets.create, body=droplet_req)
    if err:
        return jsonify({"ok": False, "error": err}), 500

    droplet = resp.get("droplet", {})
    networks = droplet.get("networks", {})
    
    save_past_config({
        "name": name,
        "region": region,
        "size": size,
        "image": image,
        "ssh_key_ids": ssh_key_ids,
        "ipv6": ipv6,
        "monitoring": monitoring,
        "backups": backups,
        "user_data": user_data
    })

    ipv4_list = networks.get("v4", [])
    ipv6_list = networks.get("v6", [])

    ip4 = next((n["ip_address"] for n in ipv4_list if n.get("type") == "public"), None)
    ip6 = next((n["ip_address"] for n in ipv6_list if n.get("type") == "public"), None)

    return jsonify({
        "ok": True,
        "id": droplet.get("id"),
        "name": droplet.get("name"),
        "status": droplet.get("status"),
        "region": droplet.get("region", {}).get("name", region),
        "size": droplet.get("size_slug", size),
        "image": droplet.get("image", {}).get("description", image),
        "ipv4": ip4,
        "ipv6": ip6,
        "note": "IP addresses may not be assigned immediately. The droplet is being provisioned.",
    })


@app.route("/api/configs", methods=["POST"])
def get_configs():
    """Get all past configurations."""
    return jsonify({"ok": True, "configs": load_past_configs()})


@app.route("/api/droplets", methods=["POST"])
def list_droplets():
    """List all droplets."""
    token = (request.json or {}).get("token", "").strip()
    if not token:
        return jsonify({"ok": False, "error": "No token"}), 400

    client = make_client(token)
    resp, err = safe_get(client.droplets.list, per_page=200)
    if err:
        return jsonify({"ok": False, "error": err}), 500

    droplets = []
    for d in resp.get("droplets", []):
        networks = d.get("networks", {})
        ipv4_list = networks.get("v4", [])
        ipv6_list = networks.get("v6", [])
        ip4 = next((n["ip_address"] for n in ipv4_list if n.get("type") == "public"), "–")
        ip6 = next((n["ip_address"] for n in ipv6_list if n.get("type") == "public"), "–")
        droplets.append({
            "id": d["id"],
            "name": d["name"],
            "status": d["status"],
            "region": d.get("region", {}).get("name", "–"),
            "size": d.get("size_slug", "–"),
            "ipv4": ip4,
            "ipv6": ip6,
            "created_at": d.get("created_at", ""),
        })

    return jsonify({"ok": True, "droplets": droplets})


@app.route("/api/delete", methods=["POST"])
def delete_droplet():
    """Delete a droplet by ID."""
    body = request.json or {}
    token = body.get("token", "").strip()
    droplet_id = body.get("droplet_id")
    if not token or not droplet_id:
        return jsonify({"ok": False, "error": "token and droplet_id required"}), 400

    client = make_client(token)
    _, err = safe_get(client.droplets.destroy, droplet_id=int(droplet_id))
    if err:
        return jsonify({"ok": False, "error": err}), 500

    return jsonify({"ok": True})


@app.route("/api/restart", methods=["POST"])
def restart_droplet():
    """Gracefully reboot a droplet by ID."""
    body = request.json or {}
    token = body.get("token", "").strip()
    droplet_id = body.get("droplet_id")
    if not token or not droplet_id:
        return jsonify({"ok": False, "error": "token and droplet_id required"}), 400

    client = make_client(token)
    resp, err = safe_get(
        client.droplet_actions.post,
        droplet_id=int(droplet_id),
        body={"type": "reboot"},
    )
    if err:
        return jsonify({"ok": False, "error": err}), 500

    action = resp.get("action", {}) if isinstance(resp, dict) else {}
    return jsonify({
        "ok": True,
        "action_id": action.get("id"),
        "status": action.get("status"),
    })


if __name__ == "__main__":
    app.run(debug=True, port=5050)
