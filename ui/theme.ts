export const palette = {
    background: "#120d1c",
    panel: "#21192c",
    line: "#42334f",
    text: "#fbf0f9",
    muted: "#e5dae9",
    player: "#6af7d6",
    bot: "#ff86af",
    accent: "#f34e87",
    warning: "#ffc779",
};

export function gameButton(label: string | (() => string), action: () => void, primary = false) {
    return UIButton(UIText(label).style({
        color: palette.text, fontSize: 18, fontWeight: 400, textAlign: "center",
    })).style({
        minHeight: 46, paddingHorizontal: 12, paddingVertical: 10, justifyContent: "center", alignItems: "center",
        bgColor: primary ? "#b9265b" : palette.panel, borderColor: primary ? palette.accent : palette.line, borderWidth: 1,
        borderRadius: 9, $pressed: { bgColor: primary ? "#a32352" : "#493851" },
    }).onClick(action);
}

export function note(label: string | (() => string)) {
    return UIText(label).style({ color: palette.muted, fontSize: 16, textAlign: "center" });
}
