#include <amxmodx>

public plugin_init() {
    register_plugin("Welcome", "1.0", "Outpost")
    server_print("[Outpost] Welcome plugin ready")
}

public client_putinserver(id) {
    if (!is_user_bot(id)) client_print(id, print_chat, "Welcome to the server!")
}
