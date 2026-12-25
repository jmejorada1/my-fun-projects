import { groupLabel, groupPalette, groupSign } from '../diary/tags';
import { Chip } from './ui/Chip';
import text from './ui/Text.module.css';

interface TagChipProps {
  tag: string;
  group: string;
}

/**
 * A response tag in its group's color. The sign and the group's name, in
 * the tooltip and the accessible text, mean nothing relies on color alone.
 */
export function TagChip({ tag, group }: TagChipProps) {
  const label = groupLabel(group);
  const sign = groupSign(group);
  return (
    <Chip palette={groupPalette(group)} title={`${label} group`}>
      {sign && <span aria-hidden="true">{sign}</span>}
      {tag}
      <span className={text.visuallyHidden}>, {label} group</span>
    </Chip>
  );
}
