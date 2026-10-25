import {
  type StartedNetwork,
  type StartedTestContainer
} from 'testcontainers';

export interface TestResources {
  network: StartedNetwork;
  containers: Array<StartedTestContainer>;
}

