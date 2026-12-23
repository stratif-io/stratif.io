import { Component, type ReactNode } from 'react'
import { Crash } from './Crash'

interface ErrorBoundaryProps {
  children: ReactNode
  /** Where we are. Anywhere else, the page gets another chance. */
  at?: string
}

/** Stops a crash from taking the whole app along. */
export class ErrorBoundary extends Component<ErrorBoundaryProps, { error?: Error }> {
  state: { error?: Error } = {}

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  componentDidUpdate({ at }: ErrorBoundaryProps) {
    if (this.state.error && at !== this.props.at) this.setState({ error: undefined })
  }

  render() {
    return this.state.error ? <Crash error={this.state.error} /> : this.props.children
  }
}
