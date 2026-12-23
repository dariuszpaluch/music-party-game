import { useEffect, useRef, useState, type ReactNode } from 'react';

import type { PublicPlayer, TradeView } from '../../../shared/game';
import { Icon } from '../../ui/Icon';
import { useTvText } from '../tvLang';
import styles from './TvGame.module.css';

const TRADE_NOTICE_MS = 7_000;

export const TradeNotice = ({ trade, players }: { trade: TradeView | null; players: PublicPlayer[] }): ReactNode => {
  const t = useTvText();
  const [shown, setShown] = useState<TradeView | null>(null);
  const seen = useRef(trade?.id ?? 0);
  const id = trade?.id;
  useEffect(() => {
    if (!trade || trade.id < seen.current) {
      seen.current = trade?.id ?? 0;
      setShown(null);

      return undefined;
    }

    if (trade.id === seen.current) {
      return undefined;
    }

    seen.current = trade.id;
    setShown(trade);
    const timer = setTimeout(() => setShown(null), TRADE_NOTICE_MS);

    return () => clearTimeout(timer);
  }, [id]);
  const trader = players.find((player) => player.id === shown?.playerId);

  if (!shown || !trader) {
    return null;
  }

  return (
    <div className={styles.tradeNotice} role="status" data-testid="trade-notice">
      <Icon name="refresh-cw" size={26} strokeWidth={2.5} />
      <span>{t.tradeNotice(trader.name, shown.card)}</span>
    </div>
  );
};
