import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@stratif-io/design-system'

interface ChoiceProps {
  label: string
  value: string
  options: { id: string; label: string }[]
  placeholder?: string
  onChange: (id: string) => void
  className?: string
}

/** A short list to choose from. */
export function Choice({ label, value, options, placeholder, onChange, className }: ChoiceProps) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger aria-label={label} className={className}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.id} value={option.id}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
