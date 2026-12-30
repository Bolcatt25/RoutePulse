import React, { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { Panel, PanelHeader, SectionIntro } from '../components/ui.tsx';

const STEPS = [
  { num: '1', title: 'Scrape GeoNode Proxies', desc: 'Open Proxies and click Scrape Proxies to pull up to 1000 endpoints sorted by lowest response time and keep only working ones.' },
  { num: '2', title: 'Validate Working Proxies', desc: 'Run Validate All using TCP Probe or HTTP Handshake to isolate reachable proxies and measure live latency.' },
  { num: '3', title: 'Configure Target & Mode', desc: 'Enter your target URL on the Dashboard, pick Direct, Organic, Referral, or Maps mode, and set session delays.' },
  { num: '4', title: 'Tune Profiles & Privacy', desc: 'Select Desktop or Mobile User Agents, screen resolution presets, scroll cadence, and privacy shield toggles.' },
  { num: '5', title: 'Launch & Inspect Logs', desc: 'Start the campaign run and monitor live proxy assignments, HTTP responses, and latencies in Logs.' },
];

const FAQS = [
  {
    q: 'How does the GeoNode proxy scraper work?',
    a: 'The backend queries https://proxylist.geonode.com/api/proxy-list sorted by responseTime ascending, deduplicates IP:PORT pairs, stores country/protocol/anonymity metadata, and never fabricates proxy entries if the API is unreachable.',
  },
  {
    q: 'Does RoutePulse use dead proxies during runs?',
    a: 'No. By default "Require validated working proxy" is enabled in Settings → Advanced. Campaigns rotate strictly across proxies that passed live validation.',
  },
  {
    q: 'What is the difference between TCP Probe and HTTP Handshake?',
    a: 'TCP Probe checks whether the proxy IP and port accept a socket connection within your timeout. HTTP Handshake verifies that the proxy actively relays an HTTP HEAD request to a public endpoint.',
  },
  {
    q: 'Where are settings, proxies, and campaigns stored?',
    a: 'Everything persists locally inside the server workspace JSON store (data/store.json) with atomic file writes and one-click JSON backup export in Settings.',
  },
];

const DOC_SECTIONS = [
  {
    id: 'analysis',
    title: 'Product Analysis & Scope',
    body: 'RoutePulse is an independently branded proxy-routing and automation workbench inspired by desktop traffic automation workflows. Core modules include Dashboard, Campaigns, GeoNode Proxies, Settings (5 tabs), Scroll System, Internal Links Navigator, Screen Resolutions, User Agents, Privacy Shield (34 controls), Browser Library, RPA Sequence Builder, Scheduler, Logs, and Documentation.',
  },
  {
    id: 'architecture',
    title: 'Runtime Architecture',
    body: 'Implemented as a full-stack React 19 + TypeScript + Vite frontend paired with an Express backend (`server.ts`). Outbound GeoNode scraping, socket/HTTP proxy validation, and campaign HTTP probing execute on the server with input validation (zod) and private/loopback IP restrictions.',
  },
  {
    id: 'desktop-note',
    title: 'Desktop vs Web Deployment',
    body: 'Because this workspace runs in a web container, it executes live network/proxy operations through Express instead of spawning local GUI Windows browser executables or generating a Windows .exe installer. All configuration schemas map cleanly if later wrapped in Electron.',
  },
];

export function HelpView() {
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [activeDoc, setActiveDoc] = useState('analysis');

  const currentDoc = DOC_SECTIONS.find((d) => d.id === activeDoc) ?? DOC_SECTIONS[0];

  return (
    <div className="h-[calc(100vh-56px-32px)] sm:h-[calc(100vh-56px-48px)] min-h-[420px] flex flex-col overflow-hidden gap-4">
      <div className="shrink-0">
        <SectionIntro
          title="Help & Documentation"
          description="Quick start guide, GeoNode proxy validation notes, and architecture reference."
        />
      </div>

      {/* Inner scrollable section only */}
      <div className="flex-1 min-h-0 overflow-y-auto pr-1 space-y-5 overscroll-contain">
      <Panel>
        <PanelHeader title="Quick Start Guide" subtitle="Five steps from empty pool to live validated run" />
        <div className="p-5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {STEPS.map((s) => (
            <div
              key={s.num}
              className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40"
            >
              <div className="text-sm font-semibold text-teal-700 dark:text-teal-400">
                {s.num}. {s.title}
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">{s.desc}</p>
            </div>
          ))}
        </div>
      </Panel>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
        <Panel>
          <PanelHeader title="Architecture Reference" subtitle="Independent specification overview" />
          <div className="p-5 space-y-4">
            <div className="flex flex-wrap gap-2">
              {DOC_SECTIONS.map((doc) => (
                <button
                  key={doc.id}
                  type="button"
                  onClick={() => setActiveDoc(doc.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                    activeDoc === doc.id
                      ? 'border-teal-600 bg-teal-50 text-teal-700 dark:border-teal-500 dark:bg-teal-500/15 dark:text-teal-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {doc.title}
                </button>
              ))}
            </div>
            <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{currentDoc.title}</h4>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">{currentDoc.body}</p>
            </div>
          </div>
        </Panel>

        <Panel>
          <PanelHeader title="Frequently Asked Questions" subtitle="Common operational questions" />
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {FAQS.map((faq, idx) => {
              const open = openFaq === idx;
              return (
                <div key={faq.q}>
                  <button
                    type="button"
                    onClick={() => setOpenFaq(open ? null : idx)}
                    className="w-full flex items-center justify-between gap-3 px-5 py-3.5 text-left hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                  >
                    <span className="text-sm font-medium text-slate-900 dark:text-slate-100">{faq.q}</span>
                    {open ? <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" /> : <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />}
                  </button>
                  {open && (
                    <div className="px-5 pb-4 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {faq.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </Panel>
      </div>
        <p className="text-center text-xs text-slate-400 dark:text-slate-500 py-2">
          Copyright © 2026 Route Pulse. All Rights Reserved.
        </p>
      </div>
    </div>
  );
}
