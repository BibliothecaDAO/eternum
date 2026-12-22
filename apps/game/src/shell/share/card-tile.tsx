import { Icon, type IconMeaning } from "@/ui/design-system/icon";

export const CardTile = ({ icon, value, label }: { icon: IconMeaning; value: string; label: string }) => (
  <span className="day-card__tile">
    <Icon name={icon} size={72} />
    <b>{value}</b>
    <small>{label}</small>
  </span>
);
