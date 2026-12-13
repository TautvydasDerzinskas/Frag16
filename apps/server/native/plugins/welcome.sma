#include <amxmodx>

public plugin_init() {
    register_plugin("Welcome", "1.0", "Frag16 Server")
    server_print("[Frag16] Welcome plugin ready")
}

public client_putinserver(id) {
    if (!is_user_bot(id)) client_print(id, print_chat, "Welcome to the server!")
}
