import { pageTitle } from 'ember-page-title';
import { LinkTo } from '@ember/routing';

<template>
  {{pageTitle "Not found"}}
  <div class="page-card empty">
    <h1 class="display">This page is not on the tour.</h1>
    <p class="muted">Press <kbd>⌘K</kbd> to search, or go back to the globe.</p>
    <LinkTo @route="index" class="btn">Back to the tour</LinkTo>
  </div>
</template>
