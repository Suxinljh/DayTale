import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { notify } from "@/components/ui/toast";
import { formatBytes } from "@/lib/format";

import { adminApi } from "../api";
import { Panel, Pill, Table, Td } from "../components/ui";

const MAX_PAGES_PER_RUN = 10;

interface Orphan {
  key: string;
  size: number;
  uploadedAt: number | null;
}

function formatTime(ms: number | null): string {
  return ms ? new Date(ms).toLocaleString("zh-CN", { hour12: false }) : "—";
}

export function StoragePage() {
  const queryClient = useQueryClient();
  const [orphans, setOrphans] = useState<Orphan[]>([]);
  const [scanned, setScanned] = useState(0);
  const [cursor, setCursor] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [missing, setMissing] = useState<
    { assetId: string; key: string; kind: string }[]
  >([]);
  const [missingBusy, setMissingBusy] = useState(false);

  const scan = async (start: string | null, reset: boolean) => {
    setBusy(true);
    const collected: Orphan[] = reset ? [] : orphans;
    let total = reset ? 0 : scanned;
    let next = start;
    try {
      for (let page = 0; page < MAX_PAGES_PER_RUN; page += 1) {
        const result = await adminApi.reconcile(next);
        collected.push(...result.orphans);
        total += result.scanned;
        next = result.nextCursor;
        if (!next) break;
      }
      setOrphans(collected);
      setScanned(total);
      setCursor(next);
      notify(next ? "本轮扫描完成，可继续。" : "扫描完成。");
    } catch (error) {
      notify(error instanceof Error ? error.message : "扫描失败");
    } finally {
      setBusy(false);
    }
  };

  const scanMissing = async () => {
    setMissingBusy(true);
    const found: { assetId: string; key: string; kind: string }[] = [];
    let next: string | null = null;
    try {
      for (let page = 0; page < MAX_PAGES_PER_RUN; page += 1) {
        const result = await adminApi.missingRefs(next);
        found.push(...result.missing);
        next = result.nextCursor;
        if (!next) break;
      }
      setMissing(found);
      notify(next ? "本轮检查完成，可继续。" : "检查完成。");
    } catch (error) {
      notify(error instanceof Error ? error.message : "检查失败");
    } finally {
      setMissingBusy(false);
    }
  };

  const enqueue = async () => {
    if (selected.size === 0) return;
    setBusy(true);
    try {
      const result = await adminApi.enqueueOrphans([...selected]);
      notify(`已入队 ${result.enqueued} 个，跳过 ${result.skipped} 个。`);
      setSelected(new Set());
      setOrphans((current) => current.filter((item) => !selected.has(item.key)));
      queryClient.invalidateQueries({ queryKey: ["admin", "jobs"] });
    } catch (error) {
      notify(error instanceof Error ? error.message : "入队失败");
    } finally {
      setBusy(false);
    }
  };

  const toggle = (key: string) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="font-display text-[24px] leading-none">存储对账</h1>
        <p className="mt-2 text-[12px] text-muted">
          扫描只读；入队需要勾选确认，且只接受 24 小时前创建的对象。
        </p>
      </div>

      <Panel
        title="孤儿对象（R2 有、D1 无引用）"
        actions={
          <div className="flex items-center gap-3 text-[12px]">
            <span className="text-muted">已扫描 {scanned}</span>
            <button
              type="button"
              className="text-muted hover:text-ink"
              disabled={busy}
              onClick={() => scan(null, true)}
            >
              {busy ? "扫描中…" : orphans.length ? "重新扫描" : "开始扫描"}
            </button>
          </div>
        }
      >
        <Table head={["", "对象 Key", "大小", "创建时间"]} empty={orphans.length === 0}>
          {orphans.map((item) => (
            <tr key={item.key}>
              <Td className="w-8">
                <input
                  type="checkbox"
                  checked={selected.has(item.key)}
                  onChange={() => toggle(item.key)}
                />
              </Td>
              <Td className="max-w-[420px] truncate font-mono text-[11px] text-ink">
                {item.key}
              </Td>
              <Td>{formatBytes(item.size)}</Td>
              <Td>{formatTime(item.uploadedAt)}</Td>
            </tr>
          ))}
        </Table>

        <div className="flex flex-wrap items-center gap-3 border-t border-line px-5 py-3 text-[12px]">
          <button
            type="button"
            className="text-muted hover:text-ink disabled:opacity-40"
            disabled={busy}
            onClick={() => scan(cursor, false)}
          >
            {cursor ? "继续扫描" : "已扫描到末尾"}
          </button>
          <span className="text-muted">已选 {selected.size}</span>
          <Button
            size="sm"
            variant="danger"
            disabled={busy || selected.size === 0}
            onClick={enqueue}
          >
            入队清理
          </Button>
        </div>
      </Panel>

      <Panel
        title="悬空引用（D1 有、R2 无对象）"
        actions={
          <button
            type="button"
            className="text-[12px] text-muted hover:text-ink"
            disabled={missingBusy}
            onClick={scanMissing}
          >
            {missingBusy ? "检查中…" : "开始检查"}
          </button>
        }
      >
        <p className="border-b border-line px-5 py-3 text-[11px] text-muted">
          只读报告，不提供修复：对象缺失通常意味着上传中断或清理误删，需要人工判断。
        </p>
        <Table head={["资产", "类型", "Key"]} empty={missing.length === 0}>
          {missing.map((item) => (
            <tr key={`${item.assetId}:${item.key}`}>
              <Td className="font-mono text-[11px]">{item.assetId.slice(0, 8)}</Td>
              <Td>
                <Pill tone="warn">{item.kind}</Pill>
              </Td>
              <Td className="max-w-[420px] truncate font-mono text-[11px]">{item.key}</Td>
            </tr>
          ))}
        </Table>
      </Panel>
    </div>
  );
}
