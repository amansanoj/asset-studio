import { Publications, ImageActions } from './Publications'
import type { ComponentProps } from 'react'
import defaultMdxComponents from 'fumadocs-ui/mdx'
import { DocsBody } from 'fumadocs-ui/layouts/spacious/page'
import { Callout } from 'fumadocs-ui/components/callout'
import { Cards, Card } from 'fumadocs-ui/components/card'
import { Step, Steps } from 'fumadocs-ui/components/steps'
import { Tab as FumadocsTab, Tabs } from 'fumadocs-ui/components/tabs'
import { TypeTable } from 'fumadocs-ui/components/type-table'

import { imageParameters } from '../openapi'
import { ConstructionSpecimen } from './ConstructionSpecimen'

function Tab(props: ComponentProps<typeof FumadocsTab>) {
  return <FumadocsTab keepMounted {...props} />
}

function ImageParameters() {
  return <TypeTable type={Object.fromEntries(imageParameters.map(({ name, schema, description }) => [name, {
    type: schema.enum?.join(' | ') ?? schema.type,
    description: description + (schema.maxLength ? ' Up to ' + schema.maxLength + ' characters.' : ''),
    default: schema.default?.toString(),
  }]))} />
}

export default {
  ...defaultMdxComponents,
  wrapper: DocsBody,
  Callout,
  Cards,
  Card,
  Step,
  Steps,
  Tab,
  Tabs,
  ImageParameters,
  ConstructionSpecimen,
  Publications,
  ImageActions,
}
