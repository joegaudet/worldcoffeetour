import { pageTitle } from 'ember-page-title';
import SiteHeader from 'worldcoffeetour/components/site-header';
import TourGlobe from 'worldcoffeetour/components/tour-globe';
import TourDock from 'worldcoffeetour/components/tour-dock';
import SiteNotice from 'worldcoffeetour/components/site-notice';
import ClientOnly from 'worldcoffeetour/components/client-only';
import SitePalette from 'worldcoffeetour/components/site-palette';

<template>
  {{pageTitle "World Coffee Tour"}}
  <SiteHeader />
  <main id="main" class="site-main">
    {{outlet}}
  </main>
  <TourDock />
  {{! After the main content in the DOM, so the keyboard reaches the page first. Fixed behind it. }}
  <TourGlobe />
  <SiteNotice />
  <ClientOnly><SitePalette /></ClientOnly>
</template>
