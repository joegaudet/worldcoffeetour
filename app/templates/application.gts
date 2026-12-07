import { pageTitle } from 'ember-page-title';

<template>
  {{pageTitle "World Coffee Tour"}}
  <header class="wct-header">
    <a class="wct-brand" href="/"><i aria-hidden="true"></i>World Coffee Tour</a>
    <nav class="wct-nav" aria-label="Main"><a href="/">The Tour</a><a
        href="https://www.instagram.com/joegaudet/"
      >Instagram</a></nav>
  </header>
  <main class="wct-main">
    {{outlet}}
  </main>
  <footer class="wct-footer">© Joe Gaudet · Made with ☕</footer>
</template>
