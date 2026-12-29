#!/usr/bin/env python3
"""Serves this folder at http://localhost:8150/ (or another port: python3 tools/serve.py 8200).
The browser is told to check every file for a newer version, so a reload always shows the latest code."""
import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

class Handler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache')
        super().end_headers()

port = int(sys.argv[1]) if len(sys.argv) > 1 else 8150
ThreadingHTTPServer(('127.0.0.1', port), partial(Handler, directory=Path(__file__).resolve().parent.parent)).serve_forever()
