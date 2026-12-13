#include <amxmodx>

public plugin_init() {
    register_plugin("Server info", "1.0", "Frag16 Server")
    register_clcmd("say /server", "show_info")
    register_clcmd("say_team /server", "show_info")
    server_print("[Frag16] Server info plugin ready")
}

public show_info(id) {
    new map[64]
    get_mapname(map, charsmax(map))
    client_print(id, print_chat, "Map: %s | Players: %d/%d", map, get_playersnum(), get_maxplayers())
    return PLUGIN_HANDLED
}
