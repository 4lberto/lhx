#!/usr/bin/env python3
"""Static server for LHX Web Edition (no-store caching)."""
import http.server, socketserver, os, sys, functools
ROOT = os.path.dirname(os.path.abspath(__file__))
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8090

class Handler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, max-age=0')
        super().end_headers()
    def log_message(self, fmt, *args):
        pass

class Server(socketserver.ThreadingTCPServer):
    allow_reuse_address = True

if __name__ == '__main__':
    with Server(('0.0.0.0', PORT), functools.partial(Handler, directory=ROOT)) as httpd:
        print(f'serving {ROOT} on http://0.0.0.0:{PORT}', flush=True)
        httpd.serve_forever()
