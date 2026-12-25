'use client';
import { AboutContent } from './about-content';
import { Dialog } from './dialog';

export function AboutDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} label="How A-List Works" className="about-dialog" onClose={onClose}>
      <AboutContent onClose={onClose} />
    </Dialog>
  );
}
