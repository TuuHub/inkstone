// The small set of controls that pieces by Claude ask for as `@/components/ui/…`,
// in the names and shapes of shadcn/ui, on the elements a browser has.

import { cva, type VariantProps } from 'class-variance-authority';
import { clsx, type ClassValue } from 'clsx';
import * as React from 'react';
import { twMerge } from 'tailwind-merge';

export const cn = (...names: ClassValue[]) => twMerge(clsx(names));

type Props<Tag extends keyof React.JSX.IntrinsicElements> = React.ComponentProps<Tag>;
const part = <Tag extends keyof React.JSX.IntrinsicElements>(Tag: Tag, own: string) => function Part({ className, ...rest }: Props<Tag>) {
  const Element = Tag as React.ElementType;
  return <Element className={cn(own, className as string)} {...rest} />;
};

export const Card = part('div', 'rounded-xl border border-border bg-card text-card-foreground');
export const CardHeader = part('div', 'flex flex-col gap-1.5 p-6');
export const CardTitle = part('h3', 'text-lg font-semibold leading-none tracking-tight');
export const CardDescription = part('p', 'text-sm text-muted-foreground');
export const CardContent = part('div', 'p-6 pt-0');
export const CardFooter = part('div', 'flex items-center p-6 pt-0');

export const buttonVariants = cva('inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-colors disabled:pointer-events-none disabled:opacity-50', {
  variants: {
    variant: {
      default: 'bg-primary text-primary-foreground hover:bg-primary/90', destructive: 'bg-destructive text-white hover:bg-destructive/90',
      outline: 'border border-border bg-transparent hover:bg-muted', secondary: 'bg-secondary text-secondary-foreground hover:bg-secondary/80',
      ghost: 'hover:bg-muted', link: 'underline-offset-4 hover:underline',
    },
    size: { default: 'h-9 px-4 py-2', sm: 'h-8 px-3 text-xs', lg: 'h-10 px-8', icon: 'h-9 w-9' },
  },
  defaultVariants: { variant: 'default', size: 'default' },
});
export function Button({ className, variant, size, asChild: _, ...rest }: Props<'button'> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  return <button type="button" className={cn(buttonVariants({ variant, size }), className)} {...rest} />;
}

export const badgeVariants = cva('inline-flex items-center rounded-md border px-2.5 py-0.5 text-xs font-semibold', {
  variants: { variant: { default: 'border-transparent bg-primary text-primary-foreground', secondary: 'border-transparent bg-secondary text-secondary-foreground', destructive: 'border-transparent bg-destructive text-white', outline: 'border-border' } },
  defaultVariants: { variant: 'default' },
});
export const Badge = ({ className, variant, ...rest }: Props<'div'> & VariantProps<typeof badgeVariants>) => <div className={cn(badgeVariants({ variant }), className)} {...rest} />;

export const Input = part('input', 'flex h-9 w-full rounded-md border border-border bg-transparent px-3 py-1 text-sm');
export const Textarea = part('textarea', 'flex min-h-16 w-full rounded-md border border-border bg-transparent px-3 py-2 text-sm');
export const Label = part('label', 'text-sm font-medium leading-none');
export const Separator = ({ className, orientation = 'horizontal', ...rest }: Props<'div'> & { orientation?: 'horizontal' | 'vertical' }) => <div role="separator" className={cn('shrink-0 bg-border', orientation === 'horizontal' ? 'h-px w-full' : 'h-full w-px', className)} {...rest} />;
export const Skeleton = part('div', 'animate-pulse rounded-md bg-muted');

export const Alert = ({ className, variant, ...rest }: Props<'div'> & { variant?: 'default' | 'destructive' }) => <div role="alert" className={cn('relative w-full rounded-lg border border-border px-4 py-3 text-sm', variant === 'destructive' && 'border-destructive text-destructive', className)} {...rest} />;
export const AlertTitle = part('h5', 'mb-1 font-medium leading-none tracking-tight');
export const AlertDescription = part('div', 'text-sm');

export const Progress = ({ className, value = 0, ...rest }: Props<'div'> & { value?: number }) => (
  <div role="progressbar" aria-valuenow={value} className={cn('relative h-2 w-full overflow-hidden rounded-full bg-secondary', className)} {...rest}>
    <div className="h-full bg-primary transition-all" style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
  </div>
);

/** What is on is said by the page that uses it, or else kept here. */
function useOwn<Value>(given: Value | undefined, first: Value, tell?: (value: Value) => void): [Value, (value: Value) => void] {
  const [own, setOwn] = React.useState(first);
  return [given ?? own, (value) => { setOwn(value); tell?.(value); }];
}

type Slide = Omit<Props<'input'>, 'value' | 'defaultValue' | 'onChange'> & { value?: number[]; defaultValue?: number[]; onValueChange?: (value: number[]) => void; onValueCommit?: (value: number[]) => void };
export function Slider({ className, value, defaultValue = [0], onValueChange, onValueCommit, ...rest }: Slide) {
  const [now, setNow] = useOwn(value, defaultValue, onValueChange);
  return <input type="range" className={cn('w-full accent-primary', className)} value={now[0]} onChange={(event) => setNow([Number(event.target.value)])} onPointerUp={() => onValueCommit?.(now)} {...rest} />;
}

type Tick = Omit<Props<'button'>, 'onChange'> & { checked?: boolean; defaultChecked?: boolean; onCheckedChange?: (on: boolean) => void };
export function Switch({ className, checked, defaultChecked = false, onCheckedChange, ...rest }: Tick) {
  const [on, setOn] = useOwn(checked, defaultChecked, onCheckedChange);
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => setOn(!on)} className={cn('inline-flex h-5 w-9 shrink-0 items-center rounded-full border-2 border-transparent transition-colors', on ? 'bg-primary' : 'bg-secondary', className)} {...rest}>
      <span className={cn('block h-4 w-4 rounded-full bg-background shadow transition-transform', on ? 'translate-x-4' : 'translate-x-0')} />
    </button>
  );
}
export function Checkbox({ className, checked, defaultChecked = false, onCheckedChange, ...rest }: Tick) {
  const [on, setOn] = useOwn(checked, defaultChecked, onCheckedChange);
  return <input type="checkbox" className={cn('h-4 w-4 accent-primary', className)} checked={on} onChange={(event) => setOn(event.target.checked)} {...rest as Props<'input'>} />;
}

const Chosen = React.createContext<[string, (value: string) => void]>(['', () => undefined]);
export function Tabs({ value, defaultValue = '', onValueChange, ...rest }: Omit<Props<'div'>, 'defaultValue'> & { value?: string; defaultValue?: string; onValueChange?: (value: string) => void }) {
  return <Chosen value={useOwn(value, defaultValue, onValueChange)}><div {...rest} /></Chosen>;
}
export const TabsList = ({ className, ...rest }: Props<'div'>) => <div role="tablist" className={cn('inline-flex h-9 items-center justify-center rounded-lg bg-muted p-1 text-muted-foreground', className)} {...rest} />;
export function TabsTrigger({ className, value, ...rest }: Props<'button'> & { value: string }) {
  const [now, choose] = React.use(Chosen);
  return <button type="button" role="tab" aria-selected={now === value} onClick={() => choose(value)} className={cn('inline-flex items-center justify-center whitespace-nowrap rounded-md px-3 py-1 text-sm font-medium transition-colors', now === value && 'bg-background text-foreground shadow', className)} {...rest} />;
}
export function TabsContent({ className, value, ...rest }: Props<'div'> & { value: string }) {
  const [now] = React.use(Chosen);
  return now === value ? <div role="tabpanel" className={cn('mt-2', className)} {...rest} /> : null;
}

// A list to choose from is the browser's own: what stands in the parts is read out of them.
interface Item { value: string; label: string }
const read = (node: React.ReactNode, found: Item[] = []): Item[] => {
  React.Children.forEach(node, (child) => {
    if (!React.isValidElement<{ value?: string; children?: React.ReactNode }>(child)) return;
    if (child.type === SelectItem) found.push({ value: child.props.value ?? '', label: said(child.props.children) });
    else read(child.props.children, found);
  });
  return found;
};
const said = (node: React.ReactNode): string => React.Children.toArray(node).map((child) => (React.isValidElement<{ children?: React.ReactNode }>(child) ? said(child.props.children) : String(child))).join('');
const look = (node: React.ReactNode, type: unknown): Record<string, string> => {
  for (const child of React.Children.toArray(node)) {
    if (!React.isValidElement<{ children?: React.ReactNode }>(child)) continue;
    if (child.type === type) return child.props as Record<string, string>;
    const inside = look(child.props.children, type);
    if (Object.keys(inside).length) return inside;
  }
  return {};
};
export function Select({ value, defaultValue = '', onValueChange, disabled, children }: { value?: string; defaultValue?: string; onValueChange?: (value: string) => void; disabled?: boolean; children?: React.ReactNode }) {
  const [now, choose] = useOwn(value, defaultValue, onValueChange);
  const { className } = look(children, SelectTrigger);
  const { placeholder } = look(children, SelectValue);
  return (
    <select disabled={disabled} value={now} onChange={(event) => choose(event.target.value)} className={cn('h-9 w-full rounded-md border border-border bg-transparent px-3 text-sm', className)}>
      {placeholder && !now && <option value="">{placeholder}</option>}
      {read(children).map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
    </select>
  );
}
const nothing = (_: { className?: string; placeholder?: string; value?: string; children?: React.ReactNode }) => null;
export const SelectTrigger = (props: Parameters<typeof nothing>[0]) => nothing(props);
export const SelectValue = (props: Parameters<typeof nothing>[0]) => nothing(props);
export const SelectContent = (props: Parameters<typeof nothing>[0]) => nothing(props);
export const SelectGroup = (props: Parameters<typeof nothing>[0]) => nothing(props);
export const SelectItem = (props: Parameters<typeof nothing>[0]) => nothing(props);
