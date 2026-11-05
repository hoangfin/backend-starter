import {
  type StartedNetwork,
  type StartedTestContainer
} from 'testcontainers';

import { type Server } from 'node:net';

export interface TestResources {
  network: StartedNetwork;
  containers: Array<StartedTestContainer>;
  servers: Array<Server>;
}

