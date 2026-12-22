// Keeps the sentence at the top of the screen at the same height while the text around it
// changes: English ↔ Turkish, colours on or off, Turkish sentences arriving (decision 0095).
// It draws nothing. A class because only getSnapshotBeforeUpdate sees the page before React changes it.
import { Component } from 'react';

interface Props {
  /** Changes whenever the text may be drawn at another height. */
  stamp: string;
  /** The element to hold on to: the first sentence on screen. */
  find: () => HTMLElement | null;
}
interface Place {
  id: string;
  top: number;
}

export class KeepPlace extends Component<Props, object, Place | null> {
  override getSnapshotBeforeUpdate(prev: Props): Place | null {
    // At the very top nothing is above the text to hold against: the title just stays in view.
    if (prev.stamp === this.props.stamp || window.scrollY <= 0) return null;
    const el = this.props.find();
    return el ? { id: el.id, top: el.getBoundingClientRect().top } : null;
  }
  override componentDidUpdate(_prev: Props, _state: object, place: Place | null) {
    if (!place) return;
    const el = document.getElementById(place.id);
    const by = el ? el.getBoundingClientRect().top - place.top : 0;
    if (Math.abs(by) >= 1) window.scrollBy(0, by);
  }
  override render() {
    return null;
  }
}
