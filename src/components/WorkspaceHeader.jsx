import React, { useEffect, useRef, useState } from "react";
import { Bell, Building2, ChevronDown, LogOut } from "lucide-react";
import { Logo } from "./InventoryArt";

export default function WorkspaceHeader({
  nav,
  page,
  navigate,
  user,
  profile,
  role,
  pending,
  busy,
  logout,
}) {
  const [menu, setMenu] = useState("");
  const header = useRef(null);
  const name =
    profile?.full_name?.trim() ||
    (typeof user?.user_metadata?.full_name === "string" &&
      user.user_metadata.full_name.trim()) ||
    user?.email?.split("@")[0] ||
    "Equipe Suprimentos";
  const parts = name.trim().split(/[\s._-]+/);
  const initials = (
    parts[0].slice(0, 1) + (parts.length > 1 ? parts.at(-1).slice(0, 1) : "")
  ).toUpperCase();
  const primary = [
    nav.find(([n]) => n === "Patrimônio"),
    nav.find(([n]) => n === "Movimentações") ??
      nav.find(([n]) => n === "Manutenções"),
    ["Obras", Building2],
  ];
  useEffect(() => {
    const close = (e) => {
      if (e.key === "Escape" || !header.current?.contains(e.target))
        setMenu("");
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, []);
  function go(target) {
    setMenu("");
    navigate(target);
  }
  const link = ([label, Icon]) => (
    <button
      key={label}
      disabled={busy}
      aria-current={label === page ? "page" : undefined}
      onClick={() => go(label)}
    >
      <Icon size={18} />
      {label}
    </button>
  );
  return (
    <div className="inv-ui" ref={header}>
      <header className="topbar">
        <div className="shell header-content">
          <div className="anchor">
            <button
              className="brand"
              title="Menu principal"
              aria-expanded={menu === "nav"}
              onClick={() => setMenu(menu === "nav" ? "" : "nav")}
            >
              <Logo />
              Suprimentos
              <ChevronDown size={15} />
            </button>
            {menu === "nav" && (
              <div className="popover header-menu">{nav.map(link)}</div>
            )}
          </div>
          <nav aria-label="Principal">{primary.map(link)}</nav>
          <div className="user-controls">
            <button
              className="bell icon-button"
              disabled={busy}
              title={pending + " solicitações pendentes"}
              aria-label={pending + " solicitações pendentes"}
              onClick={() => go("Manutenções")}
            >
              <Bell size={20} />
              {pending > 0 && <i />}
            </button>
            <span className="divider" />
            <div className="anchor">
              <button
                className="profile"
                aria-label={"Conta de " + name}
                aria-expanded={menu === "profile"}
                onClick={() => setMenu(menu === "profile" ? "" : "profile")}
              >
                <span className="avatar">{initials}</span>
                <span>{name}</span>
                <ChevronDown size={16} />
              </button>
              {menu === "profile" && (
                <div className="popover account-menu">
                  <div>
                    <strong>{user?.email || name}</strong>
                    <p>{logout ? role : "Modo de demonstração"}</p>
                  </div>
                  {nav
                    .filter(([n]) => !primary.some(([v]) => v === n))
                    .map(link)}
                  {logout && (
                    <button disabled={busy} onClick={logout}>
                      <LogOut />
                      Sair
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </header>
    </div>
  );
}
