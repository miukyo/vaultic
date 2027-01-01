import shieldCheckLinear from '@icons-d2/svg/svg/shield-check-linear.svg?raw'
import shieldCheckBold from '@icons-d2/svg/svg/shield-check-bold.svg?raw'
import keyLinear from '@icons-d2/svg/svg/key-linear.svg?raw'
import keyBold from '@icons-d2/svg/svg/key-bold.svg?raw'
import documentTextLinear from '@icons-d2/svg/svg/document-text-linear.svg?raw'
import documentTextBold from '@icons-d2/svg/svg/document-text-bold.svg?raw'
import settingsLinear from '@icons-d2/svg/svg/settings-linear.svg?raw'
import settingsBold from '@icons-d2/svg/svg/settings-bold.svg?raw'
import lockLinear from '@icons-d2/svg/svg/lock-linear.svg?raw'
import addLinear from '@icons-d2/svg/svg/add-linear.svg?raw'
import magnifierLinear from '@icons-d2/svg/svg/magnifier-linear.svg?raw'
import copyLinear from '@icons-d2/svg/svg/copy-linear.svg?raw'
import checkLinear from '@icons-d2/svg/svg/check-linear.svg?raw'
import trashBinTrashLinear from '@icons-d2/svg/svg/trash-bin-trash-linear.svg?raw'
import closeLinear from '@icons-d2/svg/svg/close-linear.svg?raw'
import eyeLinear from '@icons-d2/svg/svg/eye-linear.svg?raw'
import eyeClosedLinear from '@icons-d2/svg/svg/eye-closed-linear.svg?raw'
import qrCodeLinear from '@icons-d2/svg/svg/qr-code-linear.svg?raw'
import uploadLinear from '@icons-d2/svg/svg/upload-linear.svg?raw'
import downloadLinear from '@icons-d2/svg/svg/download-linear.svg?raw'
import cloudLinear from '@icons-d2/svg/svg/cloud-linear.svg?raw'
import refreshLinear from '@icons-d2/svg/svg/refresh-linear.svg?raw'
import starsLinear from '@icons-d2/svg/svg/stars-linear.svg?raw'
import wiFiCrossLinear from '@icons-d2/svg/svg/wi-fi-cross-linear.svg?raw'

interface IconProps {
  size?: number
  class?: string
  title?: string
  active?: boolean
}

function SolarSvg(props: { svg: string; size?: number; class?: string; title?: string }) {
  const size = () => props.size ?? 20
  return (
    <span
      class={`d2-icon ${props.class ?? ''}`}
      style={{ width: `${size()}px`, height: `${size()}px` }}
      role={props.title ? 'img' : undefined}
      aria-label={props.title}
      aria-hidden={props.title ? undefined : 'true'}
      // eslint-disable-next-line solid/no-innerhtml
      innerHTML={props.svg}
    />
  )
}

export function ShieldIcon(p: IconProps) {
  return (
    <SolarSvg
      svg={p.active ? shieldCheckBold : shieldCheckLinear}
      size={p.size}
      class={p.class}
      title={p.title}
    />
  )
}

export function KeyIcon(p: IconProps) {
  return (
    <SolarSvg
      svg={p.active ? keyBold : keyLinear}
      size={p.size}
      class={p.class}
      title={p.title}
    />
  )
}

export function NoteIcon(p: IconProps) {
  return (
    <SolarSvg
      svg={p.active ? documentTextBold : documentTextLinear}
      size={p.size}
      class={p.class}
      title={p.title}
    />
  )
}

export function SettingsIcon(p: IconProps) {
  return (
    <SolarSvg
      svg={p.active ? settingsBold : settingsLinear}
      size={p.size}
      class={p.class}
      title={p.title}
    />
  )
}

export function LockIcon(p: IconProps) {
  return <SolarSvg svg={lockLinear} size={p.size} class={p.class} title={p.title} />
}

export function PlusIcon(p: IconProps) {
  return <SolarSvg svg={addLinear} size={p.size} class={p.class} title={p.title} />
}

export function SearchIcon(p: IconProps) {
  return <SolarSvg svg={magnifierLinear} size={p.size} class={p.class} title={p.title} />
}

export function CopyIcon(p: IconProps) {
  return <SolarSvg svg={copyLinear} size={p.size} class={p.class} title={p.title} />
}

export function CheckIcon(p: IconProps) {
  return <SolarSvg svg={checkLinear} size={p.size} class={p.class} title={p.title} />
}

export function TrashIcon(p: IconProps) {
  return <SolarSvg svg={trashBinTrashLinear} size={p.size} class={p.class} title={p.title} />
}

export function CloseIcon(p: IconProps) {
  return <SolarSvg svg={closeLinear} size={p.size} class={p.class} title={p.title} />
}

export function EyeIcon(p: IconProps) {
  return <SolarSvg svg={eyeLinear} size={p.size} class={p.class} title={p.title} />
}

export function EyeOffIcon(p: IconProps) {
  return <SolarSvg svg={eyeClosedLinear} size={p.size} class={p.class} title={p.title} />
}

export function QrIcon(p: IconProps) {
  return <SolarSvg svg={qrCodeLinear} size={p.size} class={p.class} title={p.title} />
}

export function UploadIcon(p: IconProps) {
  return <SolarSvg svg={uploadLinear} size={p.size} class={p.class} title={p.title} />
}

export function DownloadIcon(p: IconProps) {
  return <SolarSvg svg={downloadLinear} size={p.size} class={p.class} title={p.title} />
}

export function CloudIcon(p: IconProps) {
  return <SolarSvg svg={cloudLinear} size={p.size} class={p.class} title={p.title} />
}

export function RefreshIcon(p: IconProps) {
  return <SolarSvg svg={refreshLinear} size={p.size} class={p.class} title={p.title} />
}

export function SparkleIcon(p: IconProps) {
  return <SolarSvg svg={starsLinear} size={p.size} class={p.class} title={p.title} />
}

export function WifiOffIcon(p: IconProps) {
  return <SolarSvg svg={wiFiCrossLinear} size={p.size} class={p.class} title={p.title} />
}
