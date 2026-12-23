/** jsdom lays nothing out: for what measures itself, everything is 600 by 200. */
export class SizedResizeObserver implements ResizeObserver {
  constructor(private readonly onResize: ResizeObserverCallback) {}

  observe() {
    const entry = { contentRect: { width: 600, height: 200 } };
    this.onResize([entry as ResizeObserverEntry], this);
  }

  unobserve() {}

  disconnect() {}
}
