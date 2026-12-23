import { useEffect, useState } from 'react'
import { Skeleton } from '@stratif-io/design-system'

const LATE = 300

/** The shape of a page while its code is on its way. Nothing at first: it is rarely late. */
export function PageSkeleton() {
  const [isLate, setLate] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setLate(true), LATE)
    return () => clearTimeout(timer)
  }, [])
  if (!isLate) return null
  return (
    <div className="flex h-full flex-col">
      <Skeleton className="my-1.5 h-[17px] w-[min(620px,80vw)] shrink-0" />
      <Skeleton className="mt-[18px] h-9 w-[min(560px,80vw)] shrink-0 max-desk:h-7" />
      <Skeleton className="mt-2.5 h-4 w-[min(420px,60vw)] shrink-0" />
      <Skeleton className="mt-[22px] flex-1 rounded-xl" />
    </div>
  )
}
