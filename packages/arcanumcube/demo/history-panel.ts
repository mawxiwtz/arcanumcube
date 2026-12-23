import type { Twist } from '@arcanumcube/core';
export function createHistoryPanel(status: HTMLElement) {
    const moves = document.querySelector<HTMLOutputElement>('#moves')!;
    const historyPanel = document.querySelector<HTMLElement>('#history')!;
    const historyMoves = document.querySelector<HTMLElement>('#history-moves')!;
    const historyText = document.querySelector<HTMLElement>('#history-text')!;
    const copyHistory = document.querySelector<HTMLButtonElement>('#copy-history')!;
    function displayHistory(history: readonly Twist[]): void {
        moves.value = `Moves: ${history.length}`;
        historyText.textContent = history.join(' ');
        historyMoves.hidden = history.length === 0;
    }

    async function copyMoveText(text: string, label: string): Promise<void> {
        if (!text) return;
        try {
            await navigator.clipboard.writeText(text);
            status.textContent = `${label} copied.`;
        } catch {
            status.textContent = `Could not copy ${label.toLowerCase()}.`;
        }
    }

    copyHistory.addEventListener('click', () => void copyMoveText(historyText.textContent, 'Move history'));

    return { displayHistory, historyPanel, copyMoveText };
}
