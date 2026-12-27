"use client";

import { useEffect, useRef, useState } from "react";

export function useMenu() {
	const [open, setOpen] = useState(false);
	const container = useRef<HTMLDivElement>(null);
	const trigger = useRef<HTMLButtonElement>(null);

	useEffect(() => {
		if (!open) return;
		function dismiss(event: Event) {
			if (
				event.target instanceof Node &&
				!container.current?.contains(event.target)
			) {
				setOpen(false);
			}
		}
		function onKeyDown(event: KeyboardEvent) {
			if (event.key === "Escape") {
				setOpen(false);
				trigger.current?.focus();
			}
		}
		document.addEventListener("pointerdown", dismiss);
		document.addEventListener("focusin", dismiss);
		document.addEventListener("keydown", onKeyDown);
		return () => {
			document.removeEventListener("pointerdown", dismiss);
			document.removeEventListener("focusin", dismiss);
			document.removeEventListener("keydown", onKeyDown);
		};
	}, [open]);

	return { open, setOpen, container, trigger };
}
