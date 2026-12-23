import {
  Button,
  Checkbox,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@stratif-io/design-system'
import type { Picked } from '../hooks/usePicked'
import { useSettings } from '../hooks/useSettings'
import { MEASURES } from '../measures'

const GROUPS = [...new Set(MEASURES.map(({ group }) => group))]

/** Every measure, what it counts, and those that the page shows. */
export function Measures({ isPicked, toggle, isUsual, reset }: Picked) {
  const settings = useSettings()
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost">Measures</Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        aria-label="Measures"
        className="max-h-[min(620px,var(--radix-popover-content-available-height))] w-[min(400px,calc(100vw-32px))] overflow-y-auto p-2"
      >
        {GROUPS.map((group) => (
          <fieldset key={group} className="pb-2">
            <legend className="px-2.5 pb-1 pt-2 text-[12.5px] text-faint">{group}</legend>
            {MEASURES.filter((measure) => measure.group === group).map(({ key, name, says }) => (
              <label
                key={key}
                className="flex cursor-pointer gap-3 rounded-md px-2.5 py-1.5 hover:bg-accent"
              >
                <Checkbox
                  checked={isPicked(key)}
                  onCheckedChange={() => toggle(key)}
                  className="mt-0.5"
                />
                <span className="text-sm">
                  <span className="block font-[560]">{name}</span>
                  <span className="block text-pretty text-[13px] text-muted-foreground">
                    {says(settings, 'period')}
                  </span>
                </span>
              </label>
            ))}
          </fieldset>
        ))}
        {!isUsual && (
          <Button variant="ghost" onClick={reset} className="w-full">
            Back to the usual five
          </Button>
        )}
      </PopoverContent>
    </Popover>
  )
}
