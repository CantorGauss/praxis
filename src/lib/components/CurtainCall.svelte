<script lang="ts">
  import { tick } from "svelte";
  import { app } from "../state/appState.svelte";
  import Avatar from "./Avatar.svelte";
  import { t } from "../i18n/ui.svelte";
  import { personaAccent } from "../services/avatar";
  import { sceneFx } from "../state/sceneFx.svelte";
  import {
    computeAwards,
    MIN_LINES_FOR_REVIEW,
    sceneStats,
    strategistAward,
  } from "../services/review";

  const s = $derived(t());
  let sheetEl = $state<HTMLDivElement | null>(null);

  const stats = $derived(sceneStats(app.messages));
  const entry = $derived(
    app.currentConversationId ? app.reviews[app.currentConversationId] : undefined,
  );
  const review = $derived(entry?.review ?? null);
  const tooEarly = $derived(stats.lines < MIN_LINES_FOR_REVIEW);

  const goals = $derived(app.curtainGoals);
  const judged = $derived(
    app.currentConversationId ? app.verdicts[app.currentConversationId] : undefined,
  );
  const verdicts = $derived(judged?.verdicts ?? []);
  const strategist = $derived(strategistAward(verdicts));
  const awards = $derived([
    ...(strategist ? [strategist] : []),
    ...computeAwards(app.messages, app.sceneCast),
  ]);
  let goalsEl = $state<HTMLUListElement | null>(null);

  // Les tampons tombent un à un ; chaque objectif atteint fait une gerbe.
  const STAMP_STAGGER_MS = 180;
  const STAMP_LAND_MS = 380;
  let lastVerdictStatus: string | undefined = undefined;
  $effect(() => {
    const status = judged?.status;
    const appeared = lastVerdictStatus === "loading" && status === "ready";
    lastVerdictStatus = status;
    if (!appeared || !app.curtainCallOpen) return;
    void tick().then(() => {
      goalsEl?.querySelectorAll<HTMLElement>(":scope > li").forEach((card, i) => {
        const stamp = card.querySelector<HTMLElement>(".stamp.won");
        if (!stamp) return;
        setTimeout(() => {
          const box = stamp.getBoundingClientRect();
          if (box.width) sceneFx.burst(box.left + box.width / 2, box.top + box.height / 2, "✨", 10);
        }, i * STAMP_STAGGER_MS + STAMP_LAND_MS);
      });
    });
  });

  // Le public réagit à la note, une fois, au moment où la critique paraît.
  let lastStatus: string | undefined = undefined;
  $effect(() => {
    const status = entry?.status;
    const stars = entry?.review?.stars ?? null;
    const appeared = lastStatus === "loading" && status === "ready";
    lastStatus = status;
    if (!appeared || !app.curtainCallOpen || stars === null) return;
    if (stars >= 4) {
      sceneFx.rain();
      sceneFx.rain({ emoji: "🌹", count: 14 });
      sceneFx.banner(s.effects.ovation);
    } else if (stars <= 1) {
      sceneFx.rain({ emoji: "🍅" });
      sceneFx.banner(s.effects.tomatoes);
    }
  });

  function nameOf(id: string): string {
    return app.sceneCast.find((p) => p.id === id)?.name ?? "?";
  }

  $effect(() => {
    if (app.curtainCallOpen) void tick().then(() => sheetEl?.focus());
  });

  function onWindowKeydown(event: KeyboardEvent) {
    if (event.key === "Escape" && app.curtainCallOpen) app.raiseCurtain();
  }
</script>

<svelte:window onkeydown={onWindowKeydown} />

{#if app.curtainCallOpen}
  <div class="curtain-overlay">
    <button class="scrim" aria-label={s.curtainCall.close} onclick={() => app.raiseCurtain()}></button>
    <span class="drape left" aria-hidden="true"></span>
    <span class="drape right" aria-hidden="true"></span>

    <div
      class="sheet"
      role="dialog"
      aria-modal="true"
      aria-labelledby="curtain-title"
      tabindex="-1"
      bind:this={sheetEl}
    >
      <header>
        <div>
          <span class="kicker">{s.curtainCall.kicker}</span>
          <h2 id="curtain-title">{s.curtainCall.title}</h2>
          <span class="stats">{s.curtainCall.stats(stats.lines, stats.narrations, stats.twists, stats.asides)}</span>
        </div>
        <button class="close" onclick={() => app.raiseCurtain()} aria-label={s.curtainCall.close}>✕</button>
      </header>

      <div class="scroll">
        <!-- La critique : une coupure de presse, un peu de travers. -->
        <article class="clipping" class:loading={entry?.status === "loading" && !review}>
          {#if tooEarly}
            <p class="placeholder">{s.curtainCall.tooEarly(MIN_LINES_FOR_REVIEW)}</p>
          {:else if review}
            <div class="masthead">{review.newspaper ?? s.curtainCall.defaultPaper}</div>
            {#if review.stars !== null}
              <div class="stars" role="img" aria-label={s.curtainCall.starsAria(review.stars)}>
                {#each Array(5) as _, i}
                  <span class="star" class:lit={i < review.stars} style:--i={i}>★</span>
                {/each}
              </div>
            {/if}
            {#if review.headline}<h3>{review.headline}</h3>{/if}
            <p class="body">{review.body}</p>
          {:else if entry?.status === "failed"}
            <p class="placeholder">{s.curtainCall.reviewFailed}</p>
          {:else}
            <p class="placeholder pencil">
              <span aria-hidden="true">✍️</span> {s.curtainCall.reviewLoading}
            </p>
          {/if}
        </article>

        {#if !tooEarly}
          <div class="review-actions">
            {#if entry?.status === "loading" && review}
              <span class="pencil small"><span aria-hidden="true">✍️</span> {s.curtainCall.reviewLoading}</span>
            {/if}
            <button
              class="btn"
              disabled={entry?.status === "loading"}
              onclick={() => void app.requestReview()}
            >
              {review ? s.curtainCall.rewrite : s.curtainCall.retry}
            </button>
          </div>
        {/if}

        {#if !tooEarly && goals.length > 0}
          <!-- Les masques tombent : ce que chacun voulait, cachait, et ce qu'il en reste. -->
          <h3 class="section-title"><span aria-hidden="true">🗝️</span> {s.curtainCall.goalsTitle}</h3>
          <ul class="goals" bind:this={goalsEl}>
            {#each goals as goal, i (goal.personaId)}
              {@const verdict = verdicts.find((v) => v.personaId === goal.personaId)}
              <li style:--i={i} style:--c={personaAccent(goal.personaId)}>
                <Avatar size={34} personaId={goal.personaId} fallbackName={goal.name} />
                <div class="goal-copy">
                  <span class="goal-name">{goal.name}</span>
                  <p><span class="goal-label">{s.curtainCall.wanted}</span> {goal.goal}</p>
                  {#if goal.secret}
                    <p>
                      <span class="goal-label">{s.curtainCall.hid}</span> {goal.secret}
                      {#if verdict && verdict.secretOut !== null}
                        <span class="secret-badge" class:out={verdict.secretOut}>
                          {verdict.secretOut ? s.curtainCall.secretOut : s.curtainCall.secretKept}
                        </span>
                      {/if}
                    </p>
                  {/if}
                  {#if verdict?.reason}<q>{verdict.reason}</q>{/if}
                </div>
                {#if verdict}
                  <span class="stamp {verdict.outcome}">{s.curtainCall.outcomes[verdict.outcome]}</span>
                {/if}
              </li>
            {/each}
          </ul>
          <div class="review-actions">
            {#if judged?.status === "loading"}
              <span class="pencil small"><span aria-hidden="true">⚖️</span> {s.curtainCall.judging}</span>
            {:else if judged?.status === "failed"}
              <span class="pencil small">{s.curtainCall.judgeFailed}</span>
            {/if}
            {#if judged?.status === "failed" || (judged?.status === "ready" && verdicts.length < goals.length)}
              <button class="btn" onclick={() => void app.requestVerdicts()}>{s.curtainCall.judgeRetry}</button>
            {/if}
          </div>
        {/if}

        <h3 class="awards-title"><span aria-hidden="true">🏆</span> {s.curtainCall.awardsTitle}</h3>
        {#if awards.length === 0}
          <p class="placeholder">{s.curtainCall.noAwards}</p>
        {:else}
          <ul class="awards">
            {#each awards as award, i (award.id)}
              {@const text = s.curtainCall.awards[award.id]}
              <li style:--i={i} style:--c={award.winnerIds[0] ? personaAccent(award.winnerIds[0]) : "var(--accent)"}>
                <span class="trophy" aria-hidden="true">{text.icon}</span>
                <div class="award-copy">
                  <span class="award-title">{text.title}</span>
                  <span class="winners">
                    {#if award.winnerIds.length === 0}
                      {s.curtainCall.director}
                    {:else}
                      {#each award.winnerIds as id (id)}
                        <span class="winner"><Avatar size={22} personaId={id} fallbackName={nameOf(id)} />{nameOf(id)}</span>
                      {/each}
                    {/if}
                  </span>
                  {#if award.quote}
                    <q>{award.quote}</q>
                  {:else}
                    <small>{text.detail(award.count)}</small>
                  {/if}
                </div>
              </li>
            {/each}
          </ul>
        {/if}
      </div>
    </div>
  </div>
{/if}

<style>
  .curtain-overlay {
    position: absolute;
    inset: 0;
    z-index: 40;
    display: grid;
    place-items: center;
    padding: 28px;
    overflow: hidden;
  }

  .scrim {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    padding: 0;
    border: 0;
    border-radius: 0;
    background: rgba(7, 4, 8, 0.78);
    backdrop-filter: blur(5px);
    cursor: default;
  }

  /* Deux pans de velours qui tombent de part et d'autre de la feuille. */
  .drape {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 13%;
    pointer-events: none;
    background:
      repeating-linear-gradient(
        90deg,
        rgba(0, 0, 0, 0.28) 0 6px,
        transparent 6px 22px
      ),
      linear-gradient(180deg, #7a1424, #4a0a15);
    box-shadow: 0 0 40px rgba(0, 0, 0, 0.6);
  }

  .drape.left {
    left: 0;
    border-bottom-right-radius: 60% 12%;
  }

  .drape.right {
    right: 0;
    border-bottom-left-radius: 60% 12%;
  }

  .sheet {
    position: relative;
    width: min(640px, 100%);
    max-height: min(84vh, 820px);
    overflow: hidden;
    display: flex;
    flex-direction: column;
    border: 1px solid rgba(197, 149, 75, 0.32);
    border-radius: 16px;
    background: var(--summary-bg);
    box-shadow: 0 32px 90px rgba(0, 0, 0, 0.72);
  }

  .sheet > header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 24px;
    padding: 20px 24px 14px;
    border-bottom: 1px solid var(--border-soft);
  }

  .kicker {
    color: var(--accent);
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.14em;
    text-transform: uppercase;
  }

  h2 {
    margin: 5px 0 3px;
    color: var(--text);
    font-family: var(--font-stage);
    font-size: 22px;
    font-weight: 600;
  }

  .stats {
    color: var(--text-faint);
    font-size: 11.5px;
  }

  .close {
    width: 32px;
    height: 32px;
    padding: 0;
    border: 1px solid var(--border);
    border-radius: 50%;
    color: var(--text-soft);
    background: color-mix(in srgb, var(--text) 4%, transparent);
  }

  .scroll {
    overflow-y: auto;
    /* Un tampon qui tombe déborde un instant : pas de barre horizontale pour si peu. */
    overflow-x: hidden;
    padding: 22px 24px 26px;
  }

  /* Coupure de presse : papier jauni, légèrement de travers. */
  .clipping {
    padding: 18px 22px 20px;
    border-radius: 3px;
    background: #f4ecd8;
    color: #2a2118;
    font-family: var(--font-stage);
    box-shadow:
      0 1px 0 rgba(0, 0, 0, 0.08),
      0 14px 34px -14px rgba(0, 0, 0, 0.6);
    transform: rotate(-0.8deg);
  }

  .masthead {
    padding-bottom: 6px;
    margin-bottom: 10px;
    border-bottom: 3px double rgba(42, 33, 24, 0.55);
    text-align: center;
    font-size: 21px;
    font-weight: 700;
    letter-spacing: 0.04em;
    font-variant: small-caps;
  }

  .stars {
    text-align: center;
    font-size: 22px;
    letter-spacing: 3px;
    line-height: 1;
    margin-bottom: 8px;
  }

  .star {
    color: rgba(42, 33, 24, 0.2);
    display: inline-block;
  }

  .star.lit {
    color: #c5952f;
  }

  .clipping h3 {
    margin: 0 0 8px;
    font-size: 18px;
    line-height: 1.3;
    font-style: italic;
  }

  .body {
    margin: 0;
    font-size: 14.5px;
    line-height: 1.65;
    text-align: justify;
    hyphens: auto;
  }

  .placeholder {
    margin: 0;
    text-align: center;
    font-style: italic;
    color: inherit;
    opacity: 0.75;
    font-size: 13.5px;
  }

  .awards-title + .placeholder {
    color: var(--text-faint);
  }

  .review-actions {
    display: flex;
    justify-content: flex-end;
    align-items: center;
    gap: 12px;
    margin-top: 14px;
  }

  .pencil.small {
    color: var(--text-faint);
    font-size: 12px;
    font-style: italic;
  }

  .awards-title,
  .section-title {
    margin: 22px 0 12px;
    color: var(--text);
    font-family: var(--font-stage);
    font-size: 17px;
    font-weight: 600;
  }

  .awards {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(250px, 1fr));
    gap: 10px;
  }

  .awards li {
    display: flex;
    gap: 12px;
    padding: 11px 13px;
    border: 1px solid var(--border-soft);
    border-left: 3px solid var(--c);
    border-radius: 12px;
    background: color-mix(in srgb, var(--c) 7%, var(--bg-panel));
  }

  .trophy {
    font-size: 26px;
    line-height: 1.1;
  }

  .award-copy {
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
  }

  .award-title {
    color: var(--accent);
    font-size: 10.5px;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }

  .winners {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 10px;
    color: var(--text);
    font-weight: 600;
    font-size: 14px;
  }

  .winner {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }

  .award-copy small {
    color: var(--text-faint);
    font-size: 11.5px;
  }

  .goals {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .goals li {
    display: flex;
    align-items: flex-start;
    gap: 12px;
    padding: 12px 14px;
    border: 1px solid var(--border-soft);
    border-left: 3px solid var(--c);
    border-radius: 12px;
    background: color-mix(in srgb, var(--c) 6%, var(--bg-panel));
  }

  .goal-copy {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }

  .goal-name {
    color: var(--text);
    font-weight: 600;
    font-size: 14px;
  }

  .goal-copy p {
    margin: 0;
    color: var(--text-soft);
    font-size: 13px;
    line-height: 1.45;
  }

  .goal-label {
    color: var(--text-faint);
    font-size: 10.5px;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }

  .secret-badge {
    display: inline-block;
    margin-left: 4px;
    padding: 0 7px;
    border-radius: 999px;
    font-size: 11px;
    white-space: nowrap;
    color: var(--text-soft);
    background: color-mix(in srgb, var(--text) 8%, transparent);
  }

  .secret-badge.out {
    color: var(--danger);
    background: color-mix(in srgb, var(--danger) 14%, transparent);
  }

  .goal-copy q {
    margin-top: 2px;
    color: var(--text);
    font-family: var(--font-stage);
    font-style: italic;
    font-size: 13px;
    line-height: 1.45;
  }

  /* Le verdict, comme un coup de tampon en marge du programme. */
  .stamp {
    --stamp: var(--accent);
    flex-shrink: 0;
    align-self: center;
    padding: 4px 10px;
    border: 2px solid var(--stamp);
    border-radius: 6px;
    color: var(--stamp);
    font-family: var(--font-stage);
    font-size: 13px;
    font-weight: 700;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    white-space: nowrap;
    transform: rotate(-8deg);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--stamp) 30%, transparent);
  }

  .stamp.won {
    --stamp: var(--ok);
  }

  .stamp.lost {
    --stamp: var(--danger);
  }

  .award-copy q {
    color: var(--text-soft);
    font-family: var(--font-stage);
    font-style: italic;
    font-size: 12.5px;
    line-height: 1.45;
  }

  @media (prefers-reduced-motion: no-preference) {
    .drape.left {
      animation: drape-fall-left 0.7s cubic-bezier(0.2, 0.8, 0.2, 1) both;
    }

    .drape.right {
      animation: drape-fall-right 0.7s cubic-bezier(0.2, 0.8, 0.2, 1) both;
    }

    .sheet {
      animation: sheet-in 0.55s 0.25s var(--spring) both;
    }

    .star.lit {
      animation: star-pop 0.45s var(--spring) both;
      animation-delay: calc(0.55s + var(--i) * 0.12s);
    }

    .awards li {
      animation: award-in 0.45s var(--spring) both;
      animation-delay: calc(0.6s + var(--i) * 0.08s);
    }

    .stamp {
      animation: stamp-in 0.38s cubic-bezier(0.5, 0, 0.75, 0) both;
      animation-delay: calc(var(--i) * 0.18s);
    }

    .pencil > span {
      display: inline-block;
      animation: scribble 0.6s ease-in-out infinite alternate;
    }
  }

  @keyframes drape-fall-left {
    from { transform: translateX(-100%); }
  }

  @keyframes drape-fall-right {
    from { transform: translateX(100%); }
  }

  /* Mouvements seuls, jamais d'opacité : une fenêtre en arrière-plan fige
     les animations, et la critique doit rester lisible quoi qu'il arrive. */
  @keyframes sheet-in {
    from { transform: translateY(18px) scale(0.97); }
  }

  @keyframes star-pop {
    0% { transform: scale(0.6) rotate(-40deg); }
    100% { transform: scale(1) rotate(0); }
  }

  /* Le tampon arrive de haut, grossi, et s'écrase en place. */
  @keyframes stamp-in {
    0% { transform: scale(1.9) rotate(-20deg); }
    100% { transform: scale(1) rotate(-8deg); }
  }

  @keyframes award-in {
    from { transform: translateY(10px) scale(0.96); }
  }

  @keyframes scribble {
    from { transform: translateX(-2px) rotate(-8deg); }
    to { transform: translateX(3px) rotate(6deg); }
  }
</style>
