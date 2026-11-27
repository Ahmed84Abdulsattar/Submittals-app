import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { Button } from '../button/button';
import { Sidebar } from './sidebar';
import { SidebarButton, SidebarItem, SidebarSection } from './sidebar-item';
import { useSidebar } from './sidebar-context';

const meta = { title: 'Components/Sidebar', parameters: { layout: 'fullscreen' } } satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

function Wordmark() {
  return <span className="text-xl font-semibold text-hero-fg">innovo</span>;
}

function User() {
  const { collapsed } = useSidebar();
  return (
    <div className="flex items-center gap-3 px-2 py-2 text-sm">
      <span
        aria-hidden="true"
        className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-aqua/14 font-semibold text-aqua"
      >
        AM
      </span>
      {!collapsed && (
        <span className="min-w-0">
          <span className="block truncate font-medium">Ahmed M.</span>
          <span className="block truncate text-xs text-hero-muted">Technical Manager</span>
        </span>
      )}
    </div>
  );
}

function Items() {
  return (
    <>
      <SidebarSection label="Overview">
        <SidebarItem href="#dashboard" icon="dashboard" label="Dashboard" current />
        <SidebarItem href="#progress" icon="progress" label="Progress" />
      </SidebarSection>
      <SidebarSection label="Logs">
        <SidebarItem href="#register" icon="register" label="Register" />
        <SidebarItem href="#subcontractors" icon="subcontractors" label="Subcontractors" />
        <SidebarItem href="#issues" icon="issues" label="Issues" />
      </SidebarSection>
      <SidebarSection label="Data">
        <SidebarItem href="#import" icon="import" label="Import" />
      </SidebarSection>
      <SidebarSection label="Admin">
        <SidebarItem href="#users" icon="users" label="Users" />
      </SidebarSection>
    </>
  );
}

function Rail({ start }: { start: boolean }) {
  const [collapsed, setCollapsed] = useState(start);
  const [dark, setDark] = useState(false);
  return (
    <div className="flex h-[640px]">
      <Sidebar
        collapsed={collapsed}
        onCollapsedChange={setCollapsed}
        logo={<Wordmark />}
        footer={
          <>
            <SidebarButton
              icon="theme"
              label="Dark theme"
              pressed={dark}
              onClick={() => setDark((v) => !v)}
            />
            <User />
          </>
        }
      >
        <Items />
      </Sidebar>
      <main className="flex-1 bg-page p-6 text-fg">
        <h1 className="text-2xl font-semibold">Page content</h1>
        <p className="text-sm text-fg-muted">
          Press [ to toggle the rail when focus is not in a field.
        </p>
      </main>
    </div>
  );
}

/** 248 px, logo, labelled sections, aqua pill on the current page, toggle in the footer. */
export const Expanded: Story = { render: () => <Rail start={false} /> };

/** 72 px rail: icons in 44 px targets, labels in the accessible name, tooltips at the inline end on hover and focus. */
export const Collapsed: Story = { render: () => <Rail start /> };

function DrawerDemo() {
  const [open, setOpen] = useState(false);
  return (
    <div className="p-4">
      <Button icon="menu" variant="secondary" onClick={() => setOpen(true)}>
        Menu
      </Button>
      <Sidebar
        variant="drawer"
        open={open}
        onClose={() => setOpen(false)}
        collapsed={false}
        onCollapsedChange={() => undefined}
        logo={<Wordmark />}
      >
        <Items />
      </Sidebar>
    </div>
  );
}

/** Phones: 300 px (max 85 vw) drawer from the inline start; focus trap, Esc, scrim click; closes on navigation. */
export const MobileDrawer: Story = {
  parameters: { viewport: { defaultViewport: 'mobile1' } },
  render: () => <DrawerDemo />,
};
