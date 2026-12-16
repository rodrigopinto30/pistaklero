import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

/*
 * Ajustes sobre el botón de shadcn:
 * - El foco usa el outline global de globals.css (visible también en alto contraste),
 *   por eso no hay `outline-none` ni anillos propios.
 * - Alto mínimo de 36 px y 40 px por defecto (la especificación pide 40 px; WCAG 2.5.8 pide ≥ 24 px).
 * - Forma de píldora en todo el sitio, como el buscador y las tarjetas.
 * - buttonVariants devuelve las clases ya combinadas (con cn): usado directo en un <Link> o un <button>,
 *   la variante gana sobre la base (por ejemplo, el borde de "outline" sobre el transparente).
 */
const buttonBase = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-full border border-transparent bg-clip-padding text-sm font-medium whitespace-nowrap transition-all select-none active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary-hover",
        outline:
          "border-input bg-card hover:bg-action hover:text-action-foreground aria-expanded:bg-action aria-expanded:text-action-foreground",
        // Lo que sale a otro sitio: con borde, para no confundirlo con la acción de Pistaklero (rellena).
        "outline-primary":
          "border-primary bg-card text-primary hover:bg-action hover:text-action-foreground",
        secondary:
          "bg-action text-action-foreground hover:bg-action-hover aria-expanded:bg-action-hover aria-expanded:text-action-foreground",
        ghost:
          "hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground",
        destructive:
          "bg-destructive/10 text-destructive hover:bg-destructive/15",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        default:
          "h-10 gap-2 px-4 has-data-[icon=inline-end]:pr-3 has-data-[icon=inline-start]:pl-3",
        sm: "h-9 gap-1.5 px-3 has-data-[icon=inline-end]:pr-2.5 has-data-[icon=inline-start]:pl-2.5",
        lg: "h-11 gap-2 px-5 text-base has-data-[icon=inline-end]:pr-4 has-data-[icon=inline-start]:pl-4",
        icon: "size-10",
        "icon-sm":
          "size-9",
        "icon-lg": "size-11",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

type ButtonVariantProps = VariantProps<typeof buttonBase>

function buttonVariants(props?: Parameters<typeof buttonBase>[0]) {
  return cn(buttonBase(props))
}

function Button({
  className,
  variant = "default",
  size = "default",
  ...props
}: ButtonPrimitive.Props & ButtonVariantProps) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants, type ButtonVariantProps }
