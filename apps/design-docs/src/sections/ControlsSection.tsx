import { useState } from "react";
import {
  AxisPopover,
  Button,
  Card,
  CardContent,
  Checkbox,
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Drawer,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Input,
  Label,
  Popover,
  PopoverContent,
  PopoverTrigger,
  ScrollArea,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Separator,
  Switch,
  Textarea,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@stratif-io/design-system";
import { ComponentRow, ComponentSection } from "../components/ComponentSection";
import { EVENTS } from "../data";

const GROWTH = [
  {
    value: "steady",
    label: "Steady",
    description: "A little more each week",
    sparklinePoints: "0,24 52,8",
  },
  {
    value: "explosive",
    label: "Explosive",
    description: "Slow, then all at once",
    sparklinePoints: "0,26 26,23 40,14 52,2",
  },
];

function DrawerDemo() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        Open the drawer
      </Button>
      <Drawer open={open} onOpenChange={setOpen} title="Menu">
        <p className="p-5">The menu of the app, on a phone.</p>
      </Drawer>
    </>
  );
}

function AxisPopoverDemo() {
  const [growth, setGrowth] = useState("steady");
  return (
    <AxisPopover
      axisId="growth"
      values={GROWTH}
      currentValue={growth}
      onSelect={setGrowth}
    >
      <Button variant="secondary">Growth: {growth}</Button>
    </AxisPopover>
  );
}

export function ControlsSection() {
  return (
    <ComponentSection id="controls" title="Controls">
      <ComponentRow label="Button">
        <Button>Default</Button>
        <Button variant="secondary">Secondary</Button>
        <Button variant="outline">Outline</Button>
        <Button variant="ghost">Ghost</Button>
        <Button variant="link">Link</Button>
        <Button variant="destructive">Destructive</Button>
      </ComponentRow>

      <ComponentRow label="Button, its sizes and its states">
        <Button size="sm">Small</Button>
        <Button>Default</Button>
        <Button size="lg">Large</Button>
        <Button loading>Loading</Button>
        <Button disabled>Disabled</Button>
      </ComponentRow>

      <ComponentRow label="Input, Textarea, Label">
        <div className="grid w-full max-w-2xl gap-4 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <Label htmlFor="host">Host</Label>
            <Input id="host" placeholder="db.example.com" />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="port">Port</Label>
            <Input id="port" defaultValue="5432" disabled />
          </div>
          <div className="grid gap-1.5 sm:col-span-2">
            <Label htmlFor="note">Note</Label>
            <Textarea id="note" rows={3} placeholder="Anything to remember" />
          </div>
        </div>
      </ComponentRow>

      <ComponentRow label="Select">
        <Select>
          <SelectTrigger className="w-48">
            <SelectValue placeholder="Choose an event" />
          </SelectTrigger>
          <SelectContent>
            {EVENTS.map(({ name }) => (
              <SelectItem key={name} value={name}>
                {name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </ComponentRow>

      <ComponentRow label="Command, to find one among many">
        <Command className="h-auto w-64 rounded-lg border">
          <CommandInput placeholder="Find a column" />
          <CommandList>
            <CommandEmpty>No column has this name.</CommandEmpty>
            <CommandGroup>
              {["user_id", "event_name", "timestamp", "country"].map((name) => (
                <CommandItem key={name}>{name}</CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </ComponentRow>

      <ComponentRow label="Checkbox and Switch">
        <Label className="flex items-center gap-2">
          <Checkbox defaultChecked /> Checked
        </Label>
        <Label className="flex items-center gap-2">
          <Checkbox /> Unchecked
        </Label>
        <Label className="flex items-center gap-2">
          <Checkbox disabled /> Disabled
        </Label>
        <Label className="ml-4 flex items-center gap-2">
          <Switch defaultChecked /> On
        </Label>
        <Label className="flex items-center gap-2">
          <Switch /> Off
        </Label>
      </ComponentRow>

      <ComponentRow label="What opens: DropdownMenu, Popover, Tooltip, Dialog, Drawer, AxisPopover">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="secondary">Open the menu</Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuLabel>The first 1,000 events</DropdownMenuLabel>
            <DropdownMenuItem>CSV</DropdownMenuItem>
            <DropdownMenuItem>Excel</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem className="text-destructive">
              Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <Popover>
          <PopoverTrigger asChild>
            <Button variant="secondary">Open the popover</Button>
          </PopoverTrigger>
          <PopoverContent className="w-64">
            Holds a few controls, next to what opened it.
          </PopoverContent>
        </Popover>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="secondary">Point at me</Button>
          </TooltipTrigger>
          <TooltipContent>One short sentence</TooltipContent>
        </Tooltip>
        <Dialog>
          <DialogTrigger asChild>
            <Button variant="secondary">Open the dialog</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Delete this connection?</DialogTitle>
              <DialogDescription>
                Its events stay where they are, in your warehouse.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="destructive">Delete</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        <DrawerDemo />
        <AxisPopoverDemo />
      </ComponentRow>

      <ComponentRow label="Card, ScrollArea, Separator">
        <Card className="w-64">
          <CardContent className="p-4">
            A border, for what can be moved or removed as one thing.
          </CardContent>
        </Card>
        <ScrollArea className="h-24 w-48 rounded-xl border text-sm">
          <ul className="grid gap-2 p-4">
            {EVENTS.map(({ name }) => (
              <li key={name}>{name}</li>
            ))}
          </ul>
        </ScrollArea>
        <div className="w-48 text-sm">
          Above
          <Separator className="my-2" />
          Below
        </div>
      </ComponentRow>
    </ComponentSection>
  );
}
