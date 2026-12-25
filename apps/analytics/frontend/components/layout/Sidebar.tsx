import { Link, useLocation, useNavigate } from 'react-router-dom'
import { AppSidebar, cn, type SidebarSection } from '@stratif-io/design-system'
import {
  Activity,
  LayoutDashboard,
  Repeat2,
  Route,
  Terminal,
  TrendingUp,
  Users,
  type LucideIcon,
} from 'lucide-react'
import { useAnalyses } from '@/features/analyses/hooks/useAnalyses'
import { analysisPath } from '@/features/analyses/path'
import { useScope } from '@/features/question/hooks/useScope'
import { writeScope } from '@/lib/scope'
import { pageAt } from '@/pages'
import { useAppStore } from '@/stores'
import { ConnectionMenu } from './ConnectionMenu'
import { ThemeMenu } from './ThemeMenu'

function Funnel({ size }: { size: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
    >
      <path d="M1.5 4h13M4 8h8M6.5 12h3" />
    </svg>
  )
}

/** The drawing of an analysis, made of lines like the others. */
const Lines = ({ d }: { d: string }) => (
  <svg
    width={16}
    height={16}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden
  >
    <path d={d} />
  </svg>
)

type Entry = [path: string, Icon: LucideIcon | typeof Funnel]

const QUESTIONS: Entry[] = [
  ['/dashboard', LayoutDashboard],
  ['/trends', TrendingUp],
  ['/funnel', Funnel],
  ['/retention', Repeat2],
  ['/paths', Route],
]
/** They come after the analyses that the server knows. */
const DATA: Entry[] = [
  ['/people', Users],
  ['/events', Activity],
  ['/query-studio', Terminal],
]

export interface SidebarProps {
  /** Links shown under the pages. */
  footerSections?: SidebarSection[]
  /** Paths of the pages to leave out. */
  hidden?: string[]
}

interface Props extends SidebarProps {
  /** On a phone, the menu goes away once something is chosen. */
  onLeave?: () => void
}

const pageOf = ([path, Icon]: Entry) => ({
  path,
  name: pageAt(path)!.name,
  icon: <Icon size={16} aria-hidden />,
})

/** The pages, each with the question in its address, then the warehouse and the theme. */
export function Sidebar({ footerSections, hidden = [], onLeave }: Props) {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const scope = useScope()
  const words = useAppStore((state) => state.pageWords)
  const isOpen = useAppStore((state) => state.sidebarOpen) || Boolean(onLeave)
  const setOpen = useAppStore((state) => state.setSidebarOpen)
  const { data: analyses = [] } = useAnalyses()

  const pages = [
    ...QUESTIONS.map(pageOf),
    ...analyses.map(({ id, name, icon }) => ({
      path: analysisPath(id),
      name,
      icon: <Lines d={icon} />,
    })),
    ...DATA.map(pageOf),
  ].filter(({ path }) => !hidden.includes(path))
  const items = pages.map(({ path, name, icon }) => {
    const href = `${path}?${writeScope(new URLSearchParams(words[path]), scope)}`
    return {
      key: path,
      label: name,
      icon,
      active: pathname === path,
      href,
      onClick: () => {
        navigate(href)
        onLeave?.()
      },
    }
  })

  return (
    <AppSidebar
      sections={[{ label: '', items }]}
      footerSections={footerSections}
      collapsed={!isOpen}
      onCollapse={(collapsed) => setOpen(!collapsed)}
      className={onLeave ? 'w-full' : 'max-desk:hidden'}
      brand={
        <Link
          to="/dashboard"
          onClick={onLeave}
          className="flex w-full min-w-0 items-center gap-2.25"
        >
          <img src="/favicon-color.svg" alt="stratif.io" className="size-6 shrink-0" />
          <span className={cn(!isOpen && 'hidden')}>
            <img src="/text-light.svg" alt="" className="w-[104px] dark:hidden" />
            <img src="/text-dark.svg" alt="" className="hidden w-[104px] dark:block" />
          </span>
        </Link>
      }
      footer={
        <>
          <ConnectionMenu
            collapsed={!isOpen}
            canManage={!hidden.includes('/connections')}
            onLeave={onLeave}
          />
          <ThemeMenu collapsed={!isOpen} />
        </>
      }
    />
  )
}
