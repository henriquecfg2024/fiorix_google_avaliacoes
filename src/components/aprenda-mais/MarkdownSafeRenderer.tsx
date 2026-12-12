'use client';

import React from 'react';
import {
  parseSafeMarkdown,
  type InlineNode,
  type MarkdownBlock,
} from '@/lib/aprenda-mais/markdown';

function renderInlines(nodes: InlineNode[], keyPrefix: string) {
  return nodes.map((node, idx) => {
    const key = `${keyPrefix}-in-${idx}`;
    switch (node.type) {
      case 'bold':
        return (
          <strong key={key} className="font-semibold text-slate-900 dark:text-slate-100">
            {node.value}
          </strong>
        );
      case 'italic':
        return (
          <em key={key} className="italic">
            {node.value}
          </em>
        );
      case 'code':
        return (
          <code
            key={key}
            className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-xs text-amber-700 dark:text-amber-300"
          >
            {node.value}
          </code>
        );
      case 'link':
        return (
          <a
            key={key}
            href={node.href}
            target="_blank"
            rel="noopener noreferrer"
            className="text-blue-600 dark:text-blue-400 underline hover:opacity-80"
          >
            {node.label}
          </a>
        );
      default:
        return <React.Fragment key={key}>{node.value}</React.Fragment>;
    }
  });
}

function renderBlock(block: MarkdownBlock, idx: number) {
  const key = `md-blk-${idx}`;
  switch (block.type) {
    case 'heading': {
      if (block.level === 1) {
        return (
          <h3
            key={key}
            className="text-lg font-bold text-slate-900 dark:text-slate-100 pt-1"
          >
            {renderInlines(block.inlines, key)}
          </h3>
        );
      }
      if (block.level === 2) {
        return (
          <h4
            key={key}
            className="text-base font-semibold text-slate-800 dark:text-slate-200 pt-2"
          >
            {renderInlines(block.inlines, key)}
          </h4>
        );
      }
      return (
        <h5
          key={key}
          className="text-sm font-semibold text-slate-800 dark:text-slate-200 pt-1"
        >
          {renderInlines(block.inlines, key)}
        </h5>
      );
    }
    case 'paragraph':
      return (
        <p key={key} className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
          {renderInlines(block.inlines, key)}
        </p>
      );
    case 'callout':
      return (
        <div
          key={key}
          className={`rounded-xl border p-4 text-sm leading-relaxed ${
            block.tone === 'warning'
              ? 'border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-200'
              : 'border-blue-500/30 bg-blue-500/10 text-blue-900 dark:text-blue-200'
          }`}
        >
          {renderInlines(block.inlines, key)}
        </div>
      );
    case 'list': {
      const Tag = block.ordered ? 'ol' : 'ul';
      return (
        <Tag
          key={key}
          className={`space-y-1.5 pl-5 text-sm text-slate-700 dark:text-slate-300 ${
            block.ordered ? 'list-decimal' : 'list-disc'
          }`}
        >
          {block.items.map((item, itemIdx) => (
            <li key={`${key}-li-${itemIdx}`} className="leading-relaxed">
              {renderInlines(item, `${key}-li-${itemIdx}`)}
            </li>
          ))}
        </Tag>
      );
    }
    case 'table':
      return (
        <div
          key={key}
          className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800"
        >
          <table className="w-full text-sm">
            <thead className="bg-slate-100 dark:bg-slate-800/70 text-xs uppercase text-slate-600 dark:text-slate-300">
              <tr>
                {block.headers.map((headerCells, hIdx) => (
                  <th key={`${key}-th-${hIdx}`} className="text-left p-3 font-semibold">
                    {renderInlines(headerCells, `${key}-th-${hIdx}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {block.rows.map((row, rIdx) => (
                <tr key={`${key}-tr-${rIdx}`}>
                  {row.map((cell, cIdx) => (
                    <td
                      key={`${key}-td-${rIdx}-${cIdx}`}
                      className="p-3 text-slate-700 dark:text-slate-300 align-top"
                    >
                      {renderInlines(cell, `${key}-td-${rIdx}-${cIdx}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
  }
}

export function MarkdownSafeRenderer({ markdown }: { markdown: string }) {
  const blocks = React.useMemo(() => parseSafeMarkdown(markdown), [markdown]);
  return <div className="space-y-4">{blocks.map((b, idx) => renderBlock(b, idx))}</div>;
}
