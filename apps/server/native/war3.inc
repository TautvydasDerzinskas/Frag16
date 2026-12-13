// War3FT on Frag16 Server. GPL-3.0-or-later.
// Track the values sent by CS instead of accessing private player offsets.
#include <cstrike_const>

native frag16_war3_enable()
native frag16_war3_account(id, delta, show)
native frag16_war3_respawn(id)
native frag16_war3_clear(id)
native frag16_war3_shield(id)
native frag16_war3_model(id, const name[])

new balance[33], inBuyZone[33], hasKit[33], CsArmorType:armorKind[33]

stock frag16_reset(id)
{
    balance[id] = inBuyZone[id] = hasKit[id] = 0
    armorKind[id] = CS_ARMOR_NONE
}

public frag16_money(id) { balance[id] = read_data(1); }
public frag16_armor(id) { armorKind[id] = read_data(1) ? CS_ARMOR_VESTHELM : CS_ARMOR_KEVLAR; }
public frag16_icon(id)
{
    new icon[32]
    read_data(2, icon, charsmax(icon))
    if (equal(icon, "buyzone")) inBuyZone[id] = read_data(1)
    if (equal(icon, "defuser")) hasKit[id] = read_data(1)
}

stock cs_get_user_buyzone(id) { return inBuyZone[id]; }
stock cs_get_user_defuse(id) { return hasKit[id]; }
stock cs_get_user_money(id) { return balance[id]; }
stock cs_set_user_money(id, amount, show)
{
    frag16_war3_account(id, amount - balance[id], show)
}
stock cs_get_user_armor(id, &CsArmorType:kind)
{
    kind = armorKind[id]
    return get_user_armor(id)
}
stock cs_set_user_armor(id, amount, CsArmorType:kind)
{
    if (amount > 0 && !get_user_armor(id))
        give_item(id, kind == CS_ARMOR_VESTHELM ? "item_assaultsuit" : "item_kevlar")
    set_user_armor(id, amount)
}
stock cs_get_user_bpammo(id, item)
{
    new clip, reserve
    get_user_ammo(id, item, clip, reserve)
    return reserve
}
