#include <amxmodx>

public plugin_init()
{
	register_plugin("Frag16 Server bots", "1.0", "Frag16 Server")
	server_print("[Frag16] Bot markers ready")
}

public client_putinserver(id)
{
	// Game DLLs can clear the fake-client flag during join; check after the client is fully connected.
	set_task(0.1, "mark_bot", id)
}

public client_disconnected(id)
{
	remove_task(id)
}

public client_infochanged(id)
{
	mark_bot(id)
}

public mark_bot(id)
{
	if (!is_user_connected(id) || !is_user_bot(id))
		return

	new marker[2]
	get_user_info(id, "*bot", marker, charsmax(marker))
	if (!equal(marker, "1"))
		set_user_info(id, "*bot", "1")
}
