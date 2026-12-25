"use client";

import { Component, type ReactNode } from "react";

/** Shows `fallback` when a part that loads later can't be fetched or drawn, instead of taking the page down. */
export class LoadGuard extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
