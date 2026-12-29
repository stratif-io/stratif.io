import type { ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { AppSidebar, cn, type SidebarItem, type SidebarSection } from '@stratif-io/design-system'
import {
  Activity,
  Braces,
  Grid3x3,
  LayoutDashboard,
  MousePointerClick,
  Repeat2,
  Route,
  SlidersHorizontal,
  Table2,
  Terminal,
  TrendingUp,
  UserCheck,
  Users,
  type LucideIcon,
} from 'lucide-react'
import { useAnalyses } from '@/features/analyses/hooks/useAnalyses'
import { analysisPath } from '@/features/analyses/path'
import { useScope } from '@/features/question/hooks/useScope'
import { openThread } from '@/lib/people'
import { writeScope } from '@/lib/scope'
import { pageAt } from '@/pages'
import { useAppStore } from '@/stores'
import type { Section } from '@/types'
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

const NEEDLE =
  'M3 21 14.2 9.8M14.2 9.8C13.4 7.6 14.6 5 16.6 3.8c1.6-1 3.4-.8 4 .4s-.2 3-1.6 4.2c-1.4 1.2-3.4 1.8-4.8 1.4ZM17.8 6.2C21.6 10 21 14 17.4 15.4S11 17 12.4 21'

type Icon = LucideIcon | typeof Funnel
/** The analyses that the server puts in this section. */
const ANALYSES = 'analyses'
/** The connection that answers. */
const SETUP = '/connections/:id'

/** What the pages are about. The Overview answers in the same order. */
const SECTIONS: {
  name: Section | 'Data'
  Icon: Icon
  pages: (typeof ANALYSES | [path: string, Icon: Icon])[]
}[] = [
  { name: 'Audience', Icon: Users, pages: [ANALYSES, ['/people', Users]] },
  {
    name: 'Behavior',
    Icon: MousePointerClick,
    pages: [['/trends', TrendingUp], ['/paths', Route], ANALYSES],
  },
  { name: 'Conversion', Icon: Funnel, pages: [['/funnel', Funnel], ANALYSES] },
  {
    name: 'Retention',
    Icon: Repeat2,
    pages: [['/retention', Repeat2], ['/loyalty', UserCheck], ANALYSES],
  },
  {
    name: 'Data',
    Icon: Table2,
    pages: [
      ['/events', Activity],
      ['/pivot', Grid3x3],
      ['/query-studio', Terminal],
      ['/reference', Braces],
      [SETUP, SlidersHorizontal],
    ],
  },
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

const drawn = (Icon: Icon) => <Icon size={16} aria-hidden />

/** The pages, each with the question in its address, then the warehouse and the theme. */
export function Sidebar({ footerSections, hidden = [], onLeave }: Props) {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const scope = useScope()
  const words = useAppStore((state) => state.pageWords)
  const isOpen = useAppStore((state) => state.sidebarOpen) || Boolean(onLeave)
  const setOpen = useAppStore((state) => state.setSidebarOpen)
  const active = useAppStore((state) => state.activeConnectionId)
  const { data: analyses = [] } = useAnalyses()

  const item = (path: string, icon: ReactNode, name = pageAt(path)!.name, href = path) => ({
    key: path,
    label: name,
    icon,
    active: pathname === path || pathname.startsWith(`${path}/`),
    href,
    onClick: () => {
      navigate(href)
      onLeave?.()
    },
  })
  /** A page that asks something: its address holds the whole question. */
  const asking = (path: string, icon: ReactNode, name?: string, left = words[path], who = scope) =>
    item(path, icon, name, `${path}?${writeScope(new URLSearchParams(left), who)}`)
  /** When the pages are about some people, their thread is the one to open. */
  const threadItem = () => {
    const icon = <Lines d={NEEDLE} />
    const theirs = openThread(scope)
    if (!theirs) return asking('/thread', icon)
    const thread = new URLSearchParams({ thread: JSON.stringify(theirs.thread) })
    return asking('/thread', icon, undefined, thread.toString(), { ...scope, ...theirs })
  }

  const itemsOf = ({ name, pages }: (typeof SECTIONS)[number]): SidebarItem[] =>
    pages
      .flatMap((page) => {
        if (page === ANALYSES)
          return analyses
            .filter(({ section }) => section === name)
            .map(({ id, name, icon }) => asking(analysisPath(id), <Lines d={icon} />, name))
        const [path, Icon] = page
        if (path !== SETUP) return asking(path, drawn(Icon))
        return active ? item(path.replace(':id', active), drawn(Icon)) : []
      })
      .filter(({ key }) => !hidden.some((path) => key.startsWith(path)))

  return (
    <AppSidebar
      sections={[
        {
          label: '',
          items: [asking('/dashboard', drawn(LayoutDashboard)), threadItem()],
        },
        ...SECTIONS.map((section) => ({
          label: section.name,
          // On a phone the menu has the whole screen: it shows every page.
          icon: onLeave ? undefined : drawn(section.Icon),
          items: itemsOf(section),
        })),
      ]}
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
