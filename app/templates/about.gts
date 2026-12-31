import { pageTitle } from 'ember-page-title';
import { service } from '@ember/service';
import { LinkTo } from '@ember/routing';
import Component from '@glimmer/component';
import type TourService from 'worldcoffeetour/services/tour';
import { countOf } from 'worldcoffeetour/utils/format';
import PassportStamp from 'worldcoffeetour/components/passport-stamp';
import WorkbenchCredits from 'worldcoffeetour/components/workbench-credits';

class About extends Component {
  @service declare tour: TourService;

  get countries() {
    return new Set(this.tour.tour.stops.map((s) => s.country)).size;
  }

  <template>
    {{pageTitle "About"}}
    <article class="page-card about" data-testid="about-page">
      <PassportStamp
        class="about-stamp"
        @full={{true}}
        @cups={{this.tour.tour.stops.length}}
      />
      <LinkTo @route="index" class="btn small about-back">← Back to the globe</LinkTo>
      <span class="kicker">About</span>
      <h1 class="display">A cup in every city</h1>
      <p class="lede">Joe has posted the coffee stops of his travels since 2015.
        So far that is
        {{countOf this.tour.tour.stops.length "stop"}}
        in
        {{this.tour.tour.cities.length}}
        cities and
        {{this.countries}}
        countries.</p>
      <p>Each stop gets one to five cups. A
        <b>5+</b>
        is a cafe he would fly back for.
        <span class="for-mouse">Press
          <kbd>⌘K</kbd>
          or
          <kbd>/</kbd>
          on any page</span><span class="for-touch">Use the search at the top of
          any page</span>
        to find a cafe or to suggest one.</p>
      {{! Joinery's style sheet loads with this page only: it has a CSS reset (Tailwind preflight). }}
      <link rel="stylesheet" href="/joinery.css" />
      <WorkbenchCredits />
    </article>
  </template>
}

<template><About /></template>
