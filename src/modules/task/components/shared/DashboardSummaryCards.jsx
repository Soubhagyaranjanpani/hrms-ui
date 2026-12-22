import React from 'react';

export default function DashboardSummaryCards({ cards = [], loading = false }) {
  return (
    <div className="cu-kpi-grid">
      {cards.map((card) => {
        const clickable = typeof card.onClick === 'function';
        const Tag = clickable ? 'button' : 'div';
        return (
          <Tag
            key={card.key || card.label}
            type={clickable ? 'button' : undefined}
            className="cu-kpi-card"
            onClick={clickable ? card.onClick : undefined}
            style={{
              cursor: clickable ? 'pointer' : 'default',
              borderLeft: card.color ? `3px solid ${card.color}` : undefined,
              outline: card.active ? `2px solid ${card.color || '#DC2626'}` : undefined,
            }}
          >
            <div className="cu-kpi-top">
              <span className="cu-kpi-label">{card.label}</span>
              {card.icon && (
                <span
                  className="cu-kpi-icon"
                  style={{
                    background: card.bg || '#FEF2F2',
                    color: card.color || '#DC2626',
                  }}
                >
                  {card.icon}
                </span>
              )}
            </div>
            <div className="cu-kpi-value" style={card.valueColor ? { color: card.valueColor } : undefined}>
              {loading ? (
                <span className="cu-kpi-spinner-wrap">
                  <span className="cu-spinner" role="status" aria-label={`Loading ${card.label}`} />
                </span>
              ) : (
                card.value
              )}
            </div>
            {card.sub && <div className="cu-kpi-sub">{card.sub}</div>}
          </Tag>
        );
      })}
    </div>
  );
}
