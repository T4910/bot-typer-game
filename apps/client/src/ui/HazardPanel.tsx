import {
	type ReactNode,
	useId,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { hazardOutline } from "./hazard";

const GLOW_WIDTHS = [24, 20, 16, 12];
/** How far the tab reaches up into the panel, matching `.hazard-tab`'s negative margin. */
const TAB_OVERLAP = 10;

function Stripes({ id, color }: { id: string; color: string }) {
	return (
		<pattern
			id={id}
			width="16"
			height="16"
			patternUnits="userSpaceOnUse"
			patternTransform="rotate(45)"
		>
			<rect width="16" height="16" fill="#17171b" />
			<rect width="8" height="16" fill={color} />
		</pattern>
	);
}

/** A see-through panel edged with hazard tape whose light flickers. */
export function HazardPanel({
	children,
	tab,
}: {
	children: ReactNode;
	tab?: ReactNode;
}) {
	const id = useId();
	const panelRef = useRef<HTMLDivElement>(null);
	const bodyRef = useRef<HTMLDivElement>(null);
	const tabRef = useRef<HTMLDivElement>(null);
	const [outline, setOutline] = useState("");

	useLayoutEffect(() => {
		const panel = panelRef.current;
		const body = bodyRef.current;
		if (!panel || !body) return;
		const measure = () => {
			const hanging = tabRef.current;
			setOutline(
				hazardOutline(
					{ width: panel.offsetWidth, height: panel.offsetHeight },
					hanging && {
						left: hanging.offsetLeft,
						width: hanging.offsetWidth,
						from: body.offsetHeight - TAB_OVERLAP,
					},
				),
			);
		};
		measure();
		const observer = new ResizeObserver(measure);
		for (const element of [panel, body, tabRef.current])
			if (element) observer.observe(element);
		return () => observer.disconnect();
	}, []);

	return (
		<div ref={panelRef} className="hazard">
			<svg aria-hidden="true">
				<defs>
					<Stripes id={`${id}dull`} color="#80691a" />
					<Stripes id={`${id}lit`} color="#ffd21f" />
				</defs>
				<g className="hazard-light" stroke="#ffd21f" strokeOpacity="0.17">
					{GLOW_WIDTHS.map((width) => (
						<path key={width} d={outline} strokeWidth={width} />
					))}
				</g>
				<path className="hazard-body" d={outline} />
				<path d={outline} stroke={`url(#${id}dull)`} strokeWidth="6" />
				<path
					className="hazard-light"
					d={outline}
					stroke={`url(#${id}lit)`}
					strokeWidth="6"
				/>
			</svg>
			<div ref={bodyRef} className="hazard-content">
				{children}
			</div>
			{tab && (
				<div ref={tabRef} className="hazard-tab">
					{tab}
				</div>
			)}
		</div>
	);
}
