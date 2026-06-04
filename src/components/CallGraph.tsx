import React, { useEffect, useRef } from 'react';
import * as d3 from 'd3';
import { CallGraphNode } from '../types';

interface CallGraphProps {
  data: CallGraphNode | null;
  selectedModuleId: string | null;
}

export const CallGraph: React.FC<CallGraphProps> = ({ data, selectedModuleId }) => {
  const svgRef = useRef<SVGSVGElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!data || !svgRef.current || !containerRef.current) return;

    const container = containerRef.current;
    const width = container.clientWidth;
    const height = container.clientHeight;

    d3.select(svgRef.current).selectAll('*').remove();

    const svg = d3.select(svgRef.current)
      .attr('width', '100%')
      .attr('height', '100%')
      .attr('viewBox', [0, 0, width, height]);

    const g = svg.append('g');

    const zoom = d3.zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.1, 3])
      .on('zoom', (event) => {
        g.attr('transform', event.transform);
      });

    svg.call(zoom);

    const root = d3.hierarchy(data);
    let i = 0;
    const rowHeight = 140;
    const colWidth = 280;
    root.eachBefore((d) => {
      d.x = i++ * rowHeight;
      d.y = d.depth * colWidth;
    });

    const initialTransform = d3.zoomIdentity.translate(width / 10, height / 10).scale(0.6);
    svg.call(zoom.transform, initialTransform);

    g.append('g')
      .attr('fill', 'none')
      .attr('stroke', '#18181b')
      .attr('stroke-width', 2)
      .selectAll('path')
      .data(root.links())
      .join('path')
      .attr('stroke-dasharray', '6,4')
      .attr('opacity', (d) => {
        if (!selectedModuleId) return 1;
        const sourceMatch = d.source.data.moduleId === selectedModuleId;
        const targetMatch = d.target.data.moduleId === selectedModuleId;
        return sourceMatch && targetMatch ? 1 : 0.15;
      })
      .attr('d', (d) => {
        const s = d.source;
        const t = d.target;
        const startX = s.y + 30;
        const startY = s.x + 50;
        return `M${startX},${startY} V${t.x} H${t.y}`;
      });

    const node = g.append('g')
      .selectAll('g')
      .data(root.descendants())
      .join('g')
      .attr('transform', (d) => `translate(${d.y},${d.x})`)
      .attr('opacity', (d) => {
        if (!selectedModuleId) return 1;
        return d.data.moduleId === selectedModuleId ? 1 : 0.18;
      });

    const cardWidth = 220;
    const cardHeight = 100;
    const headerHeight = 30;

    node.append('rect')
      .attr('x', 0)
      .attr('y', -cardHeight / 2)
      .attr('width', cardWidth)
      .attr('height', cardHeight)
      .attr('rx', 12)
      .attr('fill', 'white')
      .attr('stroke', (d) => (selectedModuleId && d.data.moduleId === selectedModuleId ? d.data.moduleColor || '#18181b' : '#18181b'))
      .attr('stroke-width', (d) => (selectedModuleId && d.data.moduleId === selectedModuleId ? 3 : 2));

    node.append('rect')
      .attr('x', 0)
      .attr('y', -cardHeight / 2)
      .attr('width', cardWidth)
      .attr('height', headerHeight)
      .attr('rx', 12)
      .attr('fill', (d) => d.data.moduleColor || '#e4e4e7');

    node.append('rect')
      .attr('x', 0)
      .attr('y', -cardHeight / 2 + 18)
      .attr('width', cardWidth)
      .attr('height', 12)
      .attr('fill', (d) => d.data.moduleColor || '#e4e4e7');

    node.append('line')
      .attr('x1', 0)
      .attr('y1', -cardHeight / 2 + headerHeight)
      .attr('x2', cardWidth)
      .attr('y2', -cardHeight / 2 + headerHeight)
      .attr('stroke', '#18181b')
      .attr('stroke-width', 2);

    node.append('text')
      .attr('x', 12)
      .attr('y', -cardHeight / 2 + 20)
      .attr('font-size', '11px')
      .attr('font-weight', '700')
      .attr('font-family', 'monospace')
      .attr('fill', '#ffffff')
      .text((d) => `${d.data.file.split('/').pop() || d.data.file}`);

    node.append('text')
      .attr('x', 12)
      .attr('y', -cardHeight / 2 + 50)
      .attr('font-size', '13px')
      .attr('font-weight', 'bold')
      .attr('fill', '#18181b')
      .text((d) => d.data.name);

    node.append('text')
      .attr('x', 12)
      .attr('y', -cardHeight / 2 + 66)
      .attr('font-size', '10px')
      .attr('font-weight', '600')
      .attr('fill', (d) => d.data.moduleColor || '#52525b')
      .text((d) => d.data.moduleName || '未分组');

    node.append('foreignObject')
      .attr('x', 12)
      .attr('y', -cardHeight / 2 + 70)
      .attr('width', cardWidth - 24)
      .attr('height', 24)
      .append('xhtml:div')
      .style('font-size', '11px')
      .style('color', '#3f3f46')
      .style('line-height', '1.4')
      .style('overflow', 'hidden')
      .style('display', '-webkit-box')
      .style('-webkit-line-clamp', '2')
      .style('-webkit-box-orient', 'vertical')
      .style('font-family', 'sans-serif')
      .text((d) => d.data.description);

    node.append('circle')
      .attr('cx', cardWidth - 15)
      .attr('cy', -cardHeight / 2 + 15)
      .attr('r', 4)
      .attr('fill', (d) => {
        if (d.data.drillDownRecommendation === 1) return '#22c55e';
        if (d.data.drillDownRecommendation === 0) return '#eab308';
        return '#94a3b8';
      });
  }, [data, selectedModuleId]);

  if (!data) {
    return (
      <div className="h-full flex items-center justify-center bg-zinc-50 text-zinc-400 italic text-sm">
        等待生成函数全景图...
      </div>
    );
  }

  return (
    <div ref={containerRef} className="h-full w-full bg-zinc-50 relative overflow-hidden">
      <div className="absolute top-4 left-4 z-10 flex flex-col gap-2">
        <div className="px-3 py-1.5 bg-white/80 backdrop-blur border border-zinc-200 rounded-lg shadow-sm">
          <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider">函数全景图</span>
        </div>
        <div className="text-[10px] text-zinc-400 bg-white/50 px-2 py-1 rounded border border-zinc-100">
          滚轮缩放，拖拽移动{selectedModuleId ? '，已按模块高亮' : ''}
        </div>
      </div>
      <svg ref={svgRef} className="h-full w-full cursor-grab active:cursor-grabbing" />
    </div>
  );
};
