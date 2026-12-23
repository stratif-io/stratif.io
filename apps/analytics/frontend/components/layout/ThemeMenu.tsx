import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
  SidebarButton,
} from '@stratif-io/design-system'
import { Monitor, Moon, Sun } from 'lucide-react'
import { useTheme } from '@/hooks'

const THEMES = [
  { value: 'light', label: 'Light', Icon: Sun },
  { value: 'dark', label: 'Dark', Icon: Moon },
  { value: 'system', label: 'System', Icon: Monitor },
] as const

export function ThemeMenu({ collapsed }: { collapsed: boolean }) {
  const { theme, setTheme } = useTheme()
  const { label, Icon } = THEMES.find(({ value }) => value === theme) ?? THEMES[2]
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <SidebarButton icon={<Icon size={16} />} label={`${label} theme`} collapsed={collapsed} />
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" className="w-[160px]">
        <DropdownMenuRadioGroup
          value={theme}
          onValueChange={(value) => setTheme(value as typeof theme)}
        >
          {THEMES.map(({ value, label, Icon }) => (
            <DropdownMenuRadioItem key={value} value={value} className="gap-2.5">
              <Icon size={16} aria-hidden="true" />
              {label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
