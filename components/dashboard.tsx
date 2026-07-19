"use client";

import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  Camera,
  ChevronDown,
  CircleDollarSign,
  Download,
  ExternalLink,
  LoaderCircle,
  Pause,
  Play,
  Plus,
  RefreshCw,
  X,
  Zap,
} from "lucide-react";
import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SmoothPriceChart } from "@/components/smooth-price-chart";
import { calculateQuoteMetrics, detectCurveFlags } from "@/lib/analytics";
import type { PriceTick } from "@/lib/chart";
import { getLocalSnapshots, loadPaperPortfolio, saveLocalSnapshot, savePaperPortfolio } from "@/lib/client-store";
import { applyPaperTrade, markPortfolio } from "@/lib/paper";
import { snapshotToCsv, snapshotToJson } from "@/lib/snapshot";
import type { Asset, CurveQuote, CurveSnapshot, NormalizedEvent, PaperPortfolio } from "@/lib/types";

const DEFAULT_EVENTS = [
  "https://polymarket.com/event/bitcoin-above-on-july-21-2026",
  "https://polymarket.com/event/bitcoin-above-on-july-23-2026",
  "https://polymarket.com/event/ethereum-above-on-july-20-2026",
];

type MarketResponse = {
  events: NormalizedEvent[];
  quotes: CurveQuote[];
  errors: { event: string; message: string }[];
  fetchedAt: string;
  error?: string;
};

type TradeSelection = { quote: CurveQuote; outcome: "YES" | "NO" } | null;

function money(value: number, decimals = 2) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: decimals }).format(value);
}

function cents(value: number | null) {
  return value === null ? "—" : value < 0.01 ? `${(value * 100).toFixed(2)}¢` : `${(value * 100).toFixed(1)}¢`;
}

function percent(value: number | null, signed = false) {
  if (value === null || !Number.isFinite(value)) return "—";
  return `${signed && value > 0 ? "+" : ""}${(value * 100).toFixed(1)}%`;
}

function shortExpiry(value: string) {
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "America/New_York" }).format(new Date(value));
}

function downloadFile(filename: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

function useCoinbaseTicker(active: boolean) {
  const [spot, setSpot] = useState<Record<Asset, number>>({ BTC: 0, ETH: 0 });
  const [history, setHistory] = useState<Record<Asset, PriceTick[]>>({ BTC: [], ETH: [] });
  const [connected, setConnected] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);

  useEffect(() => {
    if (!active) return;
    let websocket: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
    let disposed = false;
    const connect = () => {
      websocket = new WebSocket("wss://advanced-trade-ws.coinbase.com");
      websocket.onopen = () => {
        setConnected(true);
        websocket?.send(JSON.stringify({ type: "subscribe", product_ids: ["BTC-USD", "ETH-USD"], channel: "ticker" }));
      };
      websocket.onmessage = (message) => {
        try {
          const payload = JSON.parse(message.data) as { events?: { tickers?: { product_id?: string; price?: string }[] }[] };
          for (const event of payload.events ?? []) {
            for (const ticker of event.tickers ?? []) {
              const asset = ticker.product_id === "BTC-USD" ? "BTC" : ticker.product_id === "ETH-USD" ? "ETH" : null;
              const price = Number(ticker.price);
              if (asset && Number.isFinite(price)) {
                const now = Date.now();
                setSpot((current) => ({ ...current, [asset]: price }));
                setHistory((current) => {
                  const next = [...current[asset]];
                  const last = next.at(-1);
                  const point = { time: now, price };
                  if (last && now - last.time < 800) next[next.length - 1] = point;
                  else next.push(point);
                  return { ...current, [asset]: next.slice(-900) };
                });
                setUpdatedAt(new Date().toISOString());
              }
            }
          }
        } catch {
          // Ignore Coinbase control messages that do not contain ticker data.
        }
      };
      websocket.onclose = () => {
        setConnected(false);
        if (!disposed) reconnectTimer = setTimeout(connect, 2_500);
      };
      websocket.onerror = () => websocket?.close();
    };
    connect();
    return () => {
      disposed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      websocket?.close();
    };
  }, [active]);

  return { spot, history, connected, updatedAt };
}

export function Dashboard() {
  const [eventUrls, setEventUrls] = useState(DEFAULT_EVENTS);
  const [newUrl, setNewUrl] = useState("");
  const [quotes, setQuotes] = useState<CurveQuote[]>([]);
  const [events, setEvents] = useState<NormalizedEvent[]>([]);
  const [activeAsset, setActiveAsset] = useState<Asset>("BTC");
  const [view, setView] = useState<"matrix" | "analytics">("matrix");
  const [running, setRunning] = useState(true);
  const [loading, setLoading] = useState(false);
  const [lastRefresh, setLastRefresh] = useState<string | null>(null);
  const [notice, setNotice] = useState("Connecting to public market data…");
  const [volatility, setVolatility] = useState<Record<Asset, number>>({ BTC: 0.55, ETH: 0.7 });
  const [paper, setPaper] = useState<PaperPortfolio>({ initialCapital: 100, cash: 100, realizedPnl: 0, positions: {}, trades: [] });
  const [paperReady, setPaperReady] = useState(false);
  const [initialCapital, setInitialCapital] = useState("100");
  const [tradeSelection, setTradeSelection] = useState<TradeSelection>(null);
  const [tradeShares, setTradeShares] = useState("100");
  const [snapshotCount, setSnapshotCount] = useState(0);
  const abortRef = useRef<AbortController | null>(null);
  const { spot, history, connected: coinbaseConnected, updatedAt: spotUpdatedAt } = useCoinbaseTicker(running);

  const refresh = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    try {
      const response = await fetch("/api/markets", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ events: eventUrls, volatility }),
        signal: controller.signal,
      });
      const result = await response.json() as MarketResponse;
      if (!response.ok) throw new Error(result.error ?? "Market refresh failed.");
      setQuotes(result.quotes);
      setEvents(result.events);
      setLastRefresh(result.fetchedAt);
      setNotice(result.errors.length ? `${result.quotes.length} contracts live · ${result.errors.length} event warning` : `${result.quotes.length} contracts live`);
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      setNotice(error instanceof Error ? error.message : "Market refresh failed.");
    } finally {
      setLoading(false);
    }
  }, [eventUrls, volatility]);

  useEffect(() => {
    Promise.resolve().then(() => {
      setPaper(loadPaperPortfolio(100));
      setPaperReady(true);
    });
    getLocalSnapshots().then((items) => setSnapshotCount(items.length)).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (paperReady) savePaperPortfolio(paper);
  }, [paper, paperReady]);

  useEffect(() => {
    if (!running) return;
    const initialRefresh = setTimeout(refresh, 0);
    const interval = setInterval(refresh, 15_000);
    return () => {
      clearTimeout(initialRefresh);
      clearInterval(interval);
      abortRef.current?.abort();
    };
  }, [refresh, running]);

  const assetQuotes = useMemo(() => quotes.filter((quote) => quote.asset === activeAsset), [quotes, activeAsset]);
  const expiries = useMemo(() => [...new Set(assetQuotes.map((quote) => quote.expiry))].sort(), [assetQuotes]);
  const strikes = useMemo(() => [...new Set(assetQuotes.map((quote) => quote.strike))].sort((a, b) => a - b), [assetQuotes]);
  const flags = useMemo(() => detectCurveFlags(assetQuotes), [assetQuotes]);
  const marks = useMemo(() => Object.fromEntries(quotes.flatMap((quote) => [
    [quote.yesTokenId, quote.yes.bid ?? quote.yes.midpoint ?? quote.yes.ask ?? 0],
    [quote.noTokenId, quote.no.bid ?? quote.no.midpoint ?? quote.no.ask ?? 0],
  ])), [quotes]);
  const marked = useMemo(() => markPortfolio(paper, marks), [paper, marks]);

  function addEvent(event: FormEvent) {
    event.preventDefault();
    const value = newUrl.trim();
    if (!value || eventUrls.includes(value)) return;
    setEventUrls((current) => [...current, value].slice(0, 8));
    setNewUrl("");
  }

  function resetPaper() {
    const capital = Math.max(1, Number(initialCapital) || 100);
    setPaper({ initialCapital: capital, cash: capital, realizedPnl: 0, positions: {}, trades: [] });
    setNotice(`Paper ledger reset to ${money(capital)}.`);
  }

  function executePaper(side: "buy" | "sell") {
    if (!tradeSelection) return;
    const book = tradeSelection.outcome === "YES" ? tradeSelection.quote.yes : tradeSelection.quote.no;
    const tokenId = tradeSelection.outcome === "YES" ? tradeSelection.quote.yesTokenId : tradeSelection.quote.noTokenId;
    const price = side === "buy" ? book.ask : book.bid;
    const shares = Number(tradeShares);
    if (price === null) {
      setNotice(`No executable ${side} price for this outcome.`);
      return;
    }
    try {
      setPaper((current) => applyPaperTrade(current, {
        tokenId,
        side,
        shares,
        price,
        label: `${tradeSelection.quote.asset} ${tradeSelection.quote.strike.toLocaleString()} ${tradeSelection.outcome} · ${shortExpiry(tradeSelection.quote.expiry)}`,
      }));
      setNotice(`PAPER ${side.toUpperCase()} · ${shares} shares @ ${cents(price)}`);
      setTradeSelection(null);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Paper order failed.");
    }
  }

  async function captureSnapshot() {
    if (!quotes.length || !spot.BTC || !spot.ETH) {
      setNotice("Wait for both live spot prices and market books before taking a snapshot.");
      return;
    }
    const snapshot: CurveSnapshot = { id: crypto.randomUUID(), capturedAt: new Date().toISOString(), spot, quotes };
    await saveLocalSnapshot(snapshot);
    setSnapshotCount((count) => count + 1);
    try {
      const response = await fetch("/api/snapshots", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(snapshot) });
      setNotice(response.ok ? "Snapshot saved locally and to Supabase." : "Snapshot saved locally. Add Supabase env vars for cloud history.");
    } catch {
      setNotice("Snapshot saved locally; cloud storage is unavailable.");
    }
  }

  function currentSnapshot(): CurveSnapshot | null {
    if (!quotes.length) return null;
    return { id: crypto.randomUUID(), capturedAt: new Date().toISOString(), spot, quotes };
  }

  const currentSpot = spot[activeAsset];

  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="brand-lockup">
          <div className="brand-mark"><span>PB</span></div>
          <div><strong>PolyBot</strong><small>Curve Lab</small></div>
        </div>
        <div className="feed-status">
          <span className={coinbaseConnected ? "status-dot live" : "status-dot"} />
          <div><strong>{coinbaseConnected ? "Coinbase stream live" : "Connecting spot feed"}</strong><small>{spotUpdatedAt ? `Updated ${new Date(spotUpdatedAt).toLocaleTimeString()}` : "Public ticker · no auth"}</small></div>
        </div>
        <div className="header-actions">
          <button className="ghost-button" onClick={captureSnapshot}><Camera size={15} /> Snapshot <span>{snapshotCount}</span></button>
          <button className={running ? "control-button active" : "control-button"} onClick={() => setRunning((value) => !value)}>
            {running ? <Pause size={15} /> : <Play size={15} />} {running ? "Pause" : "Start"}
          </button>
        </div>
      </header>

      <section className="market-strip">
        {(["BTC", "ETH"] as Asset[]).map((asset) => (
          <button key={asset} className={activeAsset === asset ? "asset-price selected" : "asset-price"} onClick={() => setActiveAsset(asset)}>
            <span className={`asset-icon ${asset.toLowerCase()}`}>{asset === "BTC" ? "₿" : "◆"}</span>
            <div><small>{asset} / USD</small><strong>{spot[asset] ? money(spot[asset], asset === "BTC" ? 0 : 2) : "Waiting…"}</strong></div>
            <Activity size={16} />
          </button>
        ))}
        <div className="strip-stat"><small>Tracked contracts</small><strong>{quotes.length || "—"}</strong></div>
        <div className="strip-stat"><small>Curve signals</small><strong className={flags.length ? "amber" : "green"}>{flags.length}</strong></div>
        <div className="strip-stat"><small>Paper equity</small><strong className={marked.totalPnl >= 0 ? "green" : "red"}>{money(marked.equity)}</strong></div>
      </section>

      <div className="workspace">
        <aside className="left-rail">
          <section className="rail-section">
            <div className="section-heading"><span>MARKETS</span><button onClick={refresh} aria-label="Refresh market data"><RefreshCw className={loading ? "spin" : ""} size={14} /></button></div>
            <form className="url-form" onSubmit={addEvent}>
              <input value={newUrl} onChange={(event) => setNewUrl(event.target.value)} placeholder="Paste Polymarket event URL" />
              <button aria-label="Add event"><Plus size={15} /></button>
            </form>
            <div className="event-list">
              {eventUrls.map((url) => {
                const slug = url.split("/event/")[1] ?? url;
                return (
                  <div className="event-item" key={url}>
                    <span className={slug.includes("ethereum") ? "event-token eth" : "event-token btc"}>{slug.includes("ethereum") ? "◆" : "₿"}</span>
                    <div><strong>{slug.includes("ethereum") ? "Ethereum above" : "Bitcoin above"}</strong><small>{slug.replace(/^(bitcoin|ethereum)-above-on-/, "").replaceAll("-", " ")}</small></div>
                    <button onClick={() => setEventUrls((current) => current.filter((item) => item !== url))} aria-label={`Remove ${slug}`}><X size={13} /></button>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="rail-section model-controls">
            <div className="section-heading"><span>MODEL INPUTS</span><Zap size={13} /></div>
            {(["BTC", "ETH"] as Asset[]).map((asset) => (
              <label key={asset}><span>{asset} annual vol</span><strong>{Math.round(volatility[asset] * 100)}%</strong><input type="range" min="10" max="150" value={volatility[asset] * 100} onChange={(event) => setVolatility((current) => ({ ...current, [asset]: Number(event.target.value) / 100 }))} /></label>
            ))}
            <p>Confidence is a zero-drift lognormal estimate. It is a research lens, not a guarantee.</p>
          </section>

          <section className="rail-section paper-summary">
            <div className="section-heading"><span>PAPER LEDGER</span><span className="paper-label">PAPER</span></div>
            <div className="paper-metric"><small>Equity</small><strong>{money(marked.equity)}</strong><span className={marked.totalPnl >= 0 ? "green" : "red"}>{marked.totalPnl >= 0 ? "+" : ""}{money(marked.totalPnl)}</span></div>
            <div className="paper-grid"><div><small>Cash</small><strong>{money(marked.cash)}</strong></div><div><small>Open value</small><strong>{money(marked.marketValue)}</strong></div></div>
            <div className="capital-reset"><input type="number" min="1" value={initialCapital} onChange={(event) => setInitialCapital(event.target.value)} /><button onClick={resetPaper}>Reset capital</button></div>
          </section>
        </aside>

        <section className="main-panel">
          <div className="panel-toolbar">
            <div>
              <p className="eyeline">{activeAsset} ABOVE / BELOW CURVE</p>
              <h1>Strike × expiry comparison</h1>
            </div>
            <div className="view-switch"><button className={view === "matrix" ? "selected" : ""} onClick={() => setView("matrix")}>Curve matrix</button><button className={view === "analytics" ? "selected" : ""} onClick={() => setView("analytics")}>Analytics</button></div>
          </div>

          <SmoothPriceChart
            asset={activeAsset}
            connected={coinbaseConnected}
            spot={spot[activeAsset]}
            ticks={history[activeAsset]}
          />

          <div className="status-line">
            <span className={running ? "status-dot live" : "status-dot"} />
            <strong>{notice}</strong>
            <span>{lastRefresh ? `Books ${new Date(lastRefresh).toLocaleTimeString()}` : "Waiting for first book refresh"}</span>
            {loading && <LoaderCircle className="spin" size={14} />}
          </div>

          {view === "matrix" ? (
            <div className="matrix-wrap">
              <table className="curve-matrix">
                <thead><tr><th>Strike / target</th>{expiries.map((expiry) => <th key={expiry}><span>{shortExpiry(expiry)}</span><small>{Math.max(0, (new Date(expiry).getTime() - (lastRefresh ? new Date(lastRefresh).getTime() : new Date(expiry).getTime())) / 86_400_000).toFixed(1)} days</small></th>)}</tr></thead>
                <tbody>
                  {strikes.map((strike) => (
                    <tr key={strike}>
                      <th><strong>{money(strike, strike < 10_000 ? 0 : 0)}</strong><small className={currentSpot && strike > currentSpot ? "red" : "green"}>{currentSpot ? `${(((strike - currentSpot) / currentSpot) * 100).toFixed(1)}% from spot` : "spot pending"}</small></th>
                      {expiries.map((expiry) => {
                        const quote = assetQuotes.find((item) => item.strike === strike && item.expiry === expiry);
                        if (!quote) return <td className="empty-cell" key={expiry}>—</td>;
                        const flagged = flags.some((flag) => flag.quoteIds.includes(quote.id));
                        return (
                          <td key={expiry} className={flagged ? "flagged-cell" : ""}>
                            <button className="outcome-quote yes" onClick={() => setTradeSelection({ quote, outcome: "YES" })}><span>YES</span><strong>{cents(quote.yes.ask)}</strong><small>bid {cents(quote.yes.bid)}</small></button>
                            <button className="outcome-quote no" onClick={() => setTradeSelection({ quote, outcome: "NO" })}><span>NO</span><strong>{cents(quote.no.ask)}</strong><small>bid {cents(quote.no.bid)}</small></button>
                            {flagged && <span className="cell-flag"><Zap size={10} /> signal</span>}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
              {!quotes.length && <div className="empty-state"><LoaderCircle className="spin" size={24} /><strong>Resolving events and both outcome books…</strong><span>The public Gamma and CLOB APIs need no key.</span></div>}
            </div>
          ) : (
            <div className="analytics-table-wrap">
              <table className="analytics-table">
                <thead><tr><th>Target</th><th>Expiry</th><th>YES ask</th><th>NO ask</th><th>Model confidence</th><th>Edge at ask</th><th>Model theta / day</th><th>Paired cost</th><th>Book</th></tr></thead>
                <tbody>{assetQuotes.map((quote) => {
                  const metrics = currentSpot ? calculateQuoteMetrics(quote, currentSpot, volatility[activeAsset]) : null;
                  return <tr key={quote.id}><td><strong>{money(quote.strike, 0)}</strong><small>{metrics ? `${metrics.distancePercent.toFixed(1)}% from spot` : "—"}</small></td><td>{shortExpiry(quote.expiry)}<small>{metrics ? `${metrics.timeToExpiryDays.toFixed(2)}d` : "—"}</small></td><td className="green">{cents(quote.yes.ask)}</td><td className="red">{cents(quote.no.ask)}</td><td>{metrics ? percent(metrics.modelProbability) : "—"}</td><td className={(metrics?.yesEdge ?? 0) >= 0 ? "green" : "red"}>{metrics ? percent(metrics.yesEdge, true) : "—"}</td><td className={(metrics?.modelThetaPerDay ?? 0) >= 0 ? "green" : "red"}>{metrics ? percent(metrics.modelThetaPerDay, true) : "—"}</td><td>{metrics ? cents(metrics.pairedAskCost) : "—"}</td><td><button className="book-button" onClick={() => setTradeSelection({ quote, outcome: "YES" })}>Trade paper <ChevronDown size={12} /></button></td></tr>;
                })}</tbody>
              </table>
            </div>
          )}

          <div className="lower-grid">
            <section className="signals-panel">
              <div className="subpanel-heading"><div><Zap size={15} /><strong>Curve signals</strong></div><span>{flags.length} live</span></div>
              <div className="signal-list">{flags.length ? flags.slice(0, 8).map((flag, index) => <div className="signal-row" key={`${flag.type}-${index}`}><span className={`signal-icon ${flag.severity}`}><Zap size={13} /></span><div><strong>{flag.type.replaceAll("-", " ")}</strong><p>{flag.message}</p></div></div>) : <div className="quiet-state"><Activity size={17} /><span>No structural inversion in the current {activeAsset} curve.</span></div>}</div>
            </section>
            <section className="positions-panel">
              <div className="subpanel-heading"><div><CircleDollarSign size={15} /><strong>Paper positions</strong></div><span>{Object.values(paper.positions).filter((position) => position.shares > 0).length} open</span></div>
              <div className="position-list">{Object.values(paper.positions).filter((position) => position.shares > 0).slice(0, 6).map((position) => <div className="position-row" key={position.tokenId}><div><strong>{position.label}</strong><small>{position.shares.toLocaleString()} shares · avg {cents(position.averagePrice)}</small></div><span>{money(position.shares * (marks[position.tokenId] ?? position.averagePrice))}</span></div>)}{!Object.values(paper.positions).some((position) => position.shares > 0) && <div className="quiet-state"><CircleDollarSign size={17} /><span>Click any YES or NO price to paper trade the live book.</span></div>}</div>
            </section>
          </div>
        </section>

        <aside className="right-rail">
          <section className="snapshot-card">
            <div className="subpanel-heading"><div><Camera size={15} /><strong>Snapshot desk</strong></div></div>
            <p>Freeze every strike, both books, spot, and timestamp as one curve set.</p>
            <button className="primary-button" onClick={captureSnapshot}><Camera size={15} /> Capture now</button>
            <div className="export-row"><button onClick={() => { const snapshot = currentSnapshot(); if (snapshot) downloadFile(`polybot-${snapshot.capturedAt}.json`, snapshotToJson(snapshot), "application/json"); }}><Download size={13} /> JSON</button><button onClick={() => { const snapshot = currentSnapshot(); if (snapshot) downloadFile(`polybot-${snapshot.capturedAt}.csv`, snapshotToCsv(snapshot), "text/csv"); }}><Download size={13} /> CSV</button></div>
            <small>{snapshotCount} local snapshot{snapshotCount === 1 ? "" : "s"} · Supabase upgrades automatically when configured.</small>
          </section>
          <section className="source-card">
            <p className="eyeline">LIVE SOURCES</p>
            <a href="https://docs.polymarket.com/api-reference/introduction" target="_blank" rel="noreferrer"><span><i className="status-dot live" /> Polymarket CLOB</span><ExternalLink size={13} /></a>
            <a href="https://docs.cdp.coinbase.com/advanced-trade/docs/ws-overview" target="_blank" rel="noreferrer"><span><i className={coinbaseConnected ? "status-dot live" : "status-dot"} /> Coinbase ticker</span><ExternalLink size={13} /></a>
            <p>Read-only public data. Live orders are intentionally disabled in Phase 1.</p>
          </section>
          <section className="event-meta-card">
            <p className="eyeline">RESOLVED EVENTS</p>
            {events.filter((event) => event.asset === activeAsset).map((event) => <div key={event.id}><span>{shortExpiry(event.expiry)}</span><strong>{event.markets.length} strikes</strong></div>)}
          </section>
        </aside>
      </div>

      {tradeSelection && (
        <div className="trade-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) setTradeSelection(null); }}>
          <section className="trade-ticket">
            <button className="ticket-close" onClick={() => setTradeSelection(null)}><X size={16} /></button>
            <span className="paper-label">PAPER ORDER</span>
            <h2>{tradeSelection.quote.asset} above {money(tradeSelection.quote.strike, 0)}</h2>
            <p>{shortExpiry(tradeSelection.quote.expiry)} expiry · {tradeSelection.outcome}</p>
            <div className="ticket-prices"><div><small>BUY ASK</small><strong className="green">{cents((tradeSelection.outcome === "YES" ? tradeSelection.quote.yes : tradeSelection.quote.no).ask)}</strong></div><div><small>SELL BID</small><strong>{cents((tradeSelection.outcome === "YES" ? tradeSelection.quote.yes : tradeSelection.quote.no).bid)}</strong></div></div>
            <label>Shares<input type="number" min="0.01" step="0.01" value={tradeShares} onChange={(event) => setTradeShares(event.target.value)} /></label>
            <div className="ticket-total"><span>Estimated cost</span><strong>{money(Number(tradeShares || 0) * ((tradeSelection.outcome === "YES" ? tradeSelection.quote.yes : tradeSelection.quote.no).ask ?? 0))}</strong></div>
            <button className="primary-button" onClick={() => executePaper("buy")}><ArrowUpRight size={15} /> Paper buy</button>
            <button className="secondary-button" onClick={() => executePaper("sell")}><ArrowDownRight size={15} /> Trim / sell</button>
            <small>Paper fills use the displayed executable bid/ask. They never send a Polymarket order.</small>
          </section>
        </div>
      )}
    </main>
  );
}
