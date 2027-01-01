import React from 'react';
import {useLanguage} from '../contexts/LanguageContext';
import {translateUi,formatUiTemplate} from './runtime';
export const UiText = React.memo(function UiText({value}:{value:any}){const {language}=useLanguage();return <>{translateUi(value,language)}</>;});
export const UiTemplate = React.memo(function UiTemplate({pattern,values}:{pattern:string;values:any[]}){const {language}=useLanguage();return <>{formatUiTemplate(pattern,values,language)}</>;});
export const UiElement = React.memo(function UiElement({element,labels}:{element:React.ReactElement;labels:Record<string,string>}){const {language}=useLanguage();const props=Object.fromEntries(Object.entries(labels).map(([key,value])=>[key,translateUi(value,language)]));return React.cloneElement(element,props);});
