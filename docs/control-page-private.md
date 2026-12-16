# Keep the control page private

For Frag16 Self-hosted Server in Docker ([Host with Docker](../README.md#host-with-docker)). The
[server app](server-app.md) shows its controls only in its own window, so this is about the Docker image's control
page on port 8080.

**The admin lock is off by default.** Anyone who can reach the control page can manage all servers until you
set a password. On a VPS, bind the page to the host (`"127.0.0.1:8080:8080"` in Compose) before starting the
container. Connect with `ssh -L 8080:localhost:8080 you@server` and open `http://localhost:8080/` on your machine.
Only forward the game ports at your router, as [Make it public](../README.md#make-it-public) shows.

## Set a password

1. On the server list, find **Admin lock** under **This container**. On a phone, scroll past the servers.
   Choose **Set password**.
2. On the Docker host, run `docker exec frag16-server cat /data/admin-setup-code`. Substitute your container
   name if you changed it. Paste the one-time code into the dialog. Restarting an unlocked container replaces it.
3. Enter a unique password of 12 to 256 characters twice and choose **Enable lock**. You stay signed in on
   this browser. The lock covers the list, each server's controls, API calls and live events.
4. Choose **Sign out** and test the password and two-symbol check before allowing remote access over HTTPS.
   The check runs locally on the server. Tap the two pictures in the requested order, or focus each with Tab and
   press Space. Refresh for a different pair. Each challenge expires after two minutes or one attempt.

Direct play links such as `/servers/1/play/` and the game ports stay open to players. This password is separate from
in-game admin roles. Keep the whole site private if players should not have access to browser play.

## Change or remove the password

Use **Manage lock** on the server list. Both changes require the current password. Changing it signs other
browsers out. Make the control page private before turning the lock off. **Sign out** only ends the current
browser session. Sessions also end after 12 hours or at container restart.

The data volume holds a salted scrypt hash in `/data/admin-lock.json`. Back up the volume securely. If you forget the
password, first isolate the control page from other users, stop the container, move `admin-lock.json` out of the
volume and start the container again. The controls are now open. Set a new password before restoring remote access.

## Behind a reverse proxy

Use HTTPS on a dedicated host and keep port 8080 private. Forward the original host and scheme.
The browser downloads the game files through this proxy. Gameplay goes directly to UDP 27023 on the same
hostname, including for unlisted games. If the proxy runs on another machine, route that UDP port to the
container. A TCP-only SSH tunnel is enough for the controls alone. For local play on the Docker host you
can also open `http://localhost:8080/` (substitute your published control port). The server limits sign-in attempts by the connecting address and across the
container. Browsers behind one proxy share its limit of six attempts per minute. The symbol check adds friction
but cannot stop every bot. See [OWASP’s authentication guidance](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html).

## More

- [Updating and settings](updating-and-settings.md): new releases, and the container's variables.
- [apps/server/README.md](../apps/server/README.md#docker): the Docker image, in detail.
