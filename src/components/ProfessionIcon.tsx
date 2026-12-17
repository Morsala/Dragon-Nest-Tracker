import { professionIconUrl } from '../../shared/classes';

/** Иконка профессии из справочника; для неизвестной профессии ничего не рисует. */
export function ProfessionIcon({
  professionName,
  size = 24,
  className = '',
}: {
  professionName: string;
  size?: number;
  className?: string;
}) {
  const url = professionIconUrl(professionName);
  if (!url) return null;
  return (
    <img
      src={url}
      alt=""
      aria-hidden="true"
      draggable={false}
      width={size}
      height={size}
      className={`inline-block shrink-0 select-none object-contain ${className}`}
    />
  );
}
