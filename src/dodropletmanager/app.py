import threading
import sys
import webview
import os
from dodropletmanager.flask_app import app

def get_asset_path(filename):
    if getattr(sys, 'frozen', False):
        # Running as PyInstaller executable
        return os.path.join(sys._MEIPASS, filename)
    else:
        # Running as a standard python script
        # Assuming icon.ico is at the root, moving up two directories from src/dodropletmanager/app.py
        return os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(__file__))), filename)

def start_flask():
    # Run flask in a background thread
    app.run(host="127.0.0.1", port=5050, debug=False, use_reloader=False)

def main():
    # Start flask application
    flask_thread = threading.Thread(target=start_flask, daemon=True)
    flask_thread.start()
    
    # Launch pywebview window
    icon_path = get_asset_path('icon.ico')
    
    webview.create_window(
        'DO Droplet Manager', 
        'http://127.0.0.1:5050',
        width=1600,
        height=900
    )
    webview.start()

if __name__ == '__main__':
    main()
