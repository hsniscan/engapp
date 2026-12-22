import * as RadixTabs from '@radix-ui/react-tabs';
import { type ReactNode, useState } from 'react';
import { cn } from './cn';
import { Icon, type IconName } from './Icon';

export interface TabItem {
  value: string;
  label: string;
  icon?: IconName;
  content: ReactNode;
  disabled?: boolean;
}

export interface TabsProps {
  items: TabItem[];
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  /** Accessible name of the tab list. */
  label: string;
  className?: string;
}

/**
 * Pills for SECTIONS of one page (İlerleme: Genel / Kelimeler / Takvim); the row wraps on narrow
 * screens. One choice in a form → SegmentedControl; filters → Chip.
 */
export function Tabs({ items, value, defaultValue, onValueChange, label, className }: TabsProps) {
  // Radix focuses the trigger from its mousedown handler, and Chromium treats that scripted
  // focus as :focus-visible, so a tapped tab showed a focus ring around the pill. A tap
  // hides the ring until a key is pressed or focus leaves the tab list; keyboard focus shows it.
  const [pointer, setPointer] = useState(false);
  return (
    <RadixTabs.Root
      value={value}
      defaultValue={defaultValue ?? items[0]?.value}
      onValueChange={onValueChange}
      className={cn('flex flex-col', className)}
    >
      <RadixTabs.List
        aria-label={label}
        className="group/tabs flex flex-wrap gap-2"
        data-pointer={pointer || undefined}
        onPointerDown={() => setPointer(true)}
        onKeyDown={() => setPointer(false)}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setPointer(false);
        }}
      >
        {items.map((item) => (
          <RadixTabs.Trigger
            key={item.value}
            value={item.value}
            disabled={item.disabled}
            className={cn(
              'flex min-h-11 items-center justify-center gap-2 rounded-full px-5 py-1 text-center text-ui leading-tight font-semibold',
              'transition-colors duration-(--duration-micro) disabled:opacity-45',
              'bg-field text-fg hover:bg-field-hover data-[state=active]:bg-accent data-[state=active]:text-accent-fg',
              'group-data-pointer/tabs:focus-visible:outline-none',
            )}
          >
            {item.icon && <Icon name={item.icon} size={18} />}
            {item.label}
          </RadixTabs.Trigger>
        ))}
      </RadixTabs.List>
      {items.map((item) => (
        <RadixTabs.Content
          key={item.value}
          value={item.value}
          className="pt-5 focus-visible:outline-offset-4 data-[state=active]:animate-fade-in"
        >
          {item.content}
        </RadixTabs.Content>
      ))}
    </RadixTabs.Root>
  );
}
