import { pageTitle } from 'ember-page-title';
import GlobeSteps from 'worldcoffeetour/components/globe-steps';
import NotFound from 'worldcoffeetour/components/not-found';
import type { TOC } from '@ember/component/template-only';
import type { GlobeSet } from 'worldcoffeetour/components/globe-steps';
import type GlobeController from 'worldcoffeetour/controllers/globe-controller';

<template>
  {{#if @model}}
    {{pageTitle @model.title}}
    <GlobeSteps
      @set={{@model}}
      @at={{@controller.at}}
      @onAt={{@controller.setAt}}
    />
  {{else}}
    <NotFound />
  {{/if}}
</template> satisfies TOC<{
  Args: { model: GlobeSet | null; controller: GlobeController };
}>;
