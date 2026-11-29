import { GIFT_POINTS } from "../game/world";
import { ITEM_ICONS } from "./art";
import { gameButton, note, palette } from "./theme";

export function roundGuide() {
    const open = signal(false);
    const items = [
        ["cross", "Крест", "Щит на 10 секунд"],
        ["goose", "Гусь", "Вылетает из стены напротив соперника. Смени линию, чтобы увернуться."],
        ["hammer", "Кувалда", "Подбрасывает соперника вблизи"],
    ] as const;
    return UIColumn(
        gameButton(() => open.value ? "Свернуть правила" : "Как играть", () => { open.value = !open.value; }).named("round-guide"),
        UIColumn(
            note("Выигрывает тот, у кого больше очков к концу трека. Раунд длится до 75 секунд."),
            note("Двигайся джойстиком. В настройках можно выбрать стрелки. У DJ-пульта остановись и нажми «Микс». Попадай в зелёную зону, чтобы нарастить серию."),
            note("Подарок на золотой точке даёт " + GIFT_POINTS + " очков. Нажми на слот справа, чтобы использовать предмет. Пустой слот наносит удар рукой."),
            ...items.map(([kind, name, description]) => UIRow(
                UIImage(ITEM_ICONS[kind]).style({ width: 32, height: 32 }),
                UIText(name + " · " + description).style({ flex: 1, color: palette.text, fontSize: 13 }),
            ).style({ alignItems: "center", gap: 7 })),
            note("Круги на полу показывают, куда упадут предметы из толпы."),
        ).style({ display: () => open.value ? "flex" : "none", gap: 8, padding: 8 }),
    ).style({ gap: 4 });
}
